// Moving between pending comments on a made-up Files changed page: the strip, the row under the sticky bar, Next and Previous.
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
  const state = { data: {}, rows: arg.rows, commands: arg.commands };
  const answer = (m: any) => {
    if (m.type !== 'row.op') return { ok: false, state: 'no-review' };
    if (m.op === 'pr_comments') return { ok: true, viewer: 'me', author: 'sam', state: 'open', comments: state.rows, data: state.data, commands: state.commands };
    if (m.op === 'comment_save') { (state.data as any)[m.fields.node_id] = { status: m.fields.status }; return Object.assign({ ok: true }, m.fields); }
    if (m.op === 'delete_ai') return { ok: true, ids: state.rows.filter((r: any) => r.ai).map((r: any) => r.node_id), kept: 2 };
    return { ok: false, state: 'bad-op' };
  };
  const event = { addListener() {}, removeListener() {} };
  window.fake = state;
  const get = (keys: any, done: any) => { if (keys === 'prr.consent') { const said = { [keys]: { version: 1 } }; if (done) done(said); return Promise.resolve(said); } const out = keys && !Array.isArray(keys) && typeof keys === 'object' ? keys : {}; if (done) done(out); return Promise.resolve(out); };
  (window as any).chrome = { runtime: { id: 'x', getURL: (p: any) => p, sendMessage: (m: any, cb: any) => { const r = answer(m); if (cb) cb(r); return Promise.resolve(r); }, onMessage: event, getManifest: () => ({ version: '0' }) },
    storage: { local: { get, set: async () => {} }, sync: { get, set: async () => {} }, onChanged: event } };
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
    await tab.evaluate('(' + fake + ')(' + JSON.stringify({ rows: options.rows || rows(), commands: options.commands || 'ok' }) + ')');
    for (const file of entry.js) await tab.addScriptTag({ content: fs.readFileSync(path.join(OPEN, file), 'utf8') });
    for (const file of entry.css) await tab.addStyleTag({ content: fs.readFileSync(path.join(OPEN, file), 'utf8') });
    await tab.evaluate(() => { self.PRR.block.reset(); self.PRR.loop.schedule(); });
    await tab.locator('.prr-strip').waitFor({ timeout: 8000 });
    await pass(tab, 400);
    await run(tab);
    assert.deepStrictEqual(errors, []);
  } finally { await ctx.close(); }
}

const shot = async (tab: any, name: string) => { if (SHOTS) await tab.screenshot({ path: path.join(SHOTS, name + '.png') }); };
const nav = (tab: any) => tab.locator('.prr-nav');
const press = async (tab: any, at: any) => { await tab.mouse.click(at.x, at.y); await pass(tab, 500); };
const centre = async (part: any) => { const b = await part.boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
// where the comment's thread landed, and the file it is in
const landed = (tab: any, n: any) => tab.evaluate((id: any) => {
  const top = document.getElementById('r' + id)!.closest('[data-testid="review-thread"]')!.getBoundingClientRect().top;
  return Math.round(top);
}, n);
const focusName = (tab: any) => tab.evaluate(() => { let at = document.activeElement; while (at!.shadowRoot && at!.shadowRoot.activeElement) at = at!.shadowRoot.activeElement; return at!.getAttribute('aria-label') || at!.textContent.trim(); });
// "3 of 20 pending comments" reads here as "3 of 20"
const count = async (tab: any) => (await nav(tab).locator('.prr-nav-count').textContent()).replace(/ pending comments$/, '');
// bar, our row, file header, air
const ROW = 39;
// the row starts where the bar's buttons end, so only part of it reaches under the bar
const BELOW = 25;
const UNDER = 60 + BELOW + 40 + 16;
// a message said under the bar pushes the landing down by its own height, so it covers nothing
const under = (tab: any) => tab.evaluate(() => { const said = document.querySelector('.prr-said-host'); return said ? (said as any).offsetHeight : 0; }).then((h: any) => UNDER + h);

test('the strip stands 16px above the first file, on both pages', { skip: S.skip }, async () => {
  const gap = (tab: any, file: any) => tab.evaluate((f: any) => document.querySelector(f).getBoundingClientRect().top - document.querySelector('.prr-strip-host')!.getBoundingClientRect().bottom, file);
  await on({}, async (tab: any) => { await shot(tab, 'strip'); assert.strictEqual(Math.round(await gap(tab, '.diffTargetable__a')), 16); });
  const mine = rows().slice(0, 1);
  await on({ suffix: 'files', html: S.fixture('classic-files-pending.html'), rows: mine.map((r) => Object.assign(r, { id: 1, path: 'x' })) }, async (tab: any) => {
    assert.strictEqual(Math.round(await gap(tab, '.file[data-tagsearch-path]')), 16);
  });
});

// the strip where the reader can see it, and the row: never both
const alone = async (tab: any, when: any) => {
  await tab.waitForTimeout(400);
  const both = await tab.evaluate(() => {
    const strip = document.querySelector('.prr-strip-host'), row = document.querySelector('.prr-nav-host');
    const seen = (n: any) => !!n && n.checkVisibility({ visibilityProperty: true }) && n.getBoundingClientRect().bottom > 60 && n.getBoundingClientRect().top < innerHeight && n.getBoundingClientRect().height > 0;
    return seen(strip) && seen(row);
  });
  assert.strictEqual(both, false, 'strip and row together ' + when);
};

test('the strip and the row are never on screen together, by mouse or keyboard', { skip: S.skip }, async () => {
  await on({ realTime: true }, async (tab: any) => {
    const top = () => tab.evaluate(() => window.scrollTo(0, 0));
    const next = () => nav(tab).getByRole('button', { name: 'Next comment' });
    const down = async () => { await tab.evaluate(() => window.scrollTo(0, 700)); await nav(tab).waitFor(); };
    await down();
    await next().click();
    await alone(tab, 'after Next');
    await tab.mouse.wheel(0, -100000);
    await alone(tab, 'after the wheel to the top');
    await down();
    await next().focus();
    await tab.keyboard.press('Enter');
    await top();
    await alone(tab, 'with the keyboard in the row');
    await down();
    await next().hover();
    await top();
    await alone(tab, 'with the pointer on the row');
    await down();
    await nav(tab).getByRole('button', { name: 'Previous comment' }).click();
    await top();
    await alone(tab, 'after Previous');
  });
});

test('21 presses of Next without moving the pointer put every comment in view, and Previous goes back the same way', { skip: S.skip }, async () => {
  await on({}, async (tab: any) => {
    assert.strictEqual(await nav(tab).isVisible(), false, 'no row while the strip shows');
    await tab.evaluate(() => window.scrollTo(0, 700));
    await nav(tab).waitFor();
    assert.strictEqual(await count(tab), '20');
    const next = await centre(nav(tab).getByRole('button', { name: 'Next comment' }));
    const from = [];
    await press(tab, next);
    const first = Number((await count(tab)).split(' ')[0]);
    for (let i = 0; i < 21; i++) {
      if (i) await press(tab, next);
      const n = Number((await count(tab)).split(' ')[0]);
      from.push(n);
      const top = await landed(tab, n);
      assert.ok(Math.abs(top - await under(tab)) <= 2, 'comment ' + n + ' lands at ' + top);
      assert.strictEqual(await focusName(tab), 'Next comment');
      assert.strictEqual(await tab.locator('.prr-announce').textContent().then((t: import('node:test').TestContext) => (t as any).includes('Comment ' + n + ' of 20. ' + PLAN[n - 1].file + ', line ' + PLAN[n - 1].line + '. No status.')), true);
      if (i === 4) await shot(tab, 'landed');
    }
    assert.deepStrictEqual(from, Array.from({ length: 21 }, (_, i) => (first - 1 + i) % 20 + 1));
    const prev = await centre(nav(tab).getByRole('button', { name: 'Previous comment' }));
    for (let i = 1; i <= 21; i++) {
      await press(tab, prev);
      const n = (from[20] - 1 - i + 40) % 20 + 1;
      assert.strictEqual(await count(tab), n + ' of 20');
      assert.ok(Math.abs(await landed(tab, n) - await under(tab)) <= 2, 'comment ' + n);
    }
    assert.strictEqual(await focusName(tab), 'Previous comment');
  });
});

test('a closed file is opened by Expand file, and Expand all lines is never pressed', { skip: S.skip }, async () => {
  await on({ closed: FILES[1] }, async (tab: any) => {
    const next = tab.locator('.prr-strip').getByRole('button', { name: 'Next comment' });
    for (let i = 0; i < 8; i++) { await (i ? nav(tab).getByRole('button', { name: 'Next comment' }) : next).click(); await pass(tab, 600); }
    assert.strictEqual(await count(tab), '8 of 20');
    assert.deepStrictEqual(await tab.evaluate(() => (window as any).pressed), ['toggle']);
    assert.ok(Math.abs(await landed(tab, 8) - UNDER) <= 2);
  });
});

test('a file GitHub has not loaded is not called old, and an outdated comment is', { skip: S.skip }, async () => {
  for (const [outdated, words, action] of [[false, 'GitHub has not loaded src/far.ts yet.', 'Try again'], [true, 'This comment is on an older version of the code.', 'See it on Conversation']]) {
    const far = Object.assign(rows()[0], { id: 99, node_id: 'far', thread: 'far', path: 'src/far.ts', line: 3, outdated });
    await on({ rows: [far] }, async (tab: any) => {
      await tab.locator('.prr-strip').getByRole('button', { name: 'Next comment' }).click();
      const said = tab.locator('.prr-page-said');
      await said.getByText(words).waitFor({ timeout: 9000 });
      assert.strictEqual(await said.getByRole('button', { name: action }).count(), 1);
    });
  }
});

const sticking = (tab: any) => tab.evaluate(() => ({ head: getComputedStyle((document.querySelector('[class*="diffHeaderWrapper__"]') as any)).top, styles: document.querySelectorAll('style[data-prr-offset]').length,
  page: document.documentElement.scrollHeight, strip: Math.round(document.querySelector('.prr-strip-host')!.getBoundingClientRect().top + window.scrollY) }));

test('the file headers leave room for the row from the start, nothing moves when it shows, and it leaves nothing behind', { skip: S.skip }, async () => {
  await on({}, async (tab: any) => {
    const before = await sticking(tab);
    assert.deepStrictEqual([before.head, before.styles], [60 + BELOW - 0.5 + 'px', 1]);
    await scrollDown(tab);
    const row = await tab.locator('.prr-nav-host').boundingBox();
    assert.deepStrictEqual(await sticking(tab), before);
    assert.strictEqual(row.y + row.height + 'px', before.head, 'the headers stick at the foot of the row');
    assert.strictEqual(Math.round(row.height), ROW);
    await tab.evaluate(() => window.scrollTo(0, 0));
    await pass(tab, 300);
    assert.deepStrictEqual(await sticking(tab), before);
    await scrollDown(tab);
    await tab.evaluate(() => self.PRR.pageActions.remove());
    assert.strictEqual(await tab.locator('.prr-nav-host, style[data-prr-offset], [data-prr-under]').count(), 0);
    assert.strictEqual(await tab.evaluate(() => getComputedStyle(document.querySelector('[class*="diffHeaderWrapper__"]')!).top), '60px');
  });
});

test('a control reached by keyboard is not left behind the bar, the row or the file header', { skip: S.skip }, async () => {
  await on({ realTime: true }, async (tab: any) => {
    await tab.evaluate(() => {
      const cells = document.querySelectorAll('.diffEntry__a')[0]!.querySelectorAll('td[style]');
      [cells[2], cells[3]].forEach((cell, i) => cell!.prepend(Object.assign(document.createElement('button'), { id: 'key' + i, textContent: 'key' })));
    });
    await scrollDown(tab);
    // the first one sits behind the row and the header, the second is in the open
    await tab.evaluate(() => { window.scrollBy(0, document.getElementById('key0')!.getBoundingClientRect().top - 80); document.getElementById('key1')!.focus({ preventScroll: true }); });
    await tab.waitForTimeout(100);
    for (let i = 0; i < 20 && await tab.evaluate(() => document.activeElement!.id) !== 'key0'; i++) await tab.keyboard.press('Shift+Tab');
    await tab.waitForTimeout(200);
    const got = await tab.evaluate(() => ({ id: document.activeElement!.id, top: document.activeElement!.getBoundingClientRect().top, head: document.querySelector('[class*="diffHeaderWrapper__"]')!.getBoundingClientRect().bottom }));
    assert.strictEqual(got.id, 'key0');
    assert.ok(got.top >= got.head, 'the control is at ' + got.top + ', the header ends at ' + got.head);
  });
});

test('Next comment ends level with GitHub\u2019s review button, however far in it sits', { skip: S.skip }, async () => {
  for (const width of [1469, 1012, 768, 400]) {
    await on({ width }, async (tab: any) => {
      await tab.addStyleTag({ content: 'section[class*="stickyHeader__"] { padding-right: 46px !important; }' });
      await scrollDown(tab);
      const last = await tab.locator('section button[class*="ReviewMenuButton"]').boundingBox();
      const next = await nav(tab).getByRole('button', { name: 'Next comment' }).boundingBox();
      assert.ok(Math.abs(last.x + last.width - next.x - next.width) < 0.5, width + ': ' + (next.x + next.width - last.x - last.width));
    });
  }
});

test('the row and Actions never break GitHub\u2019s bar, light and dark', { skip: S.skip }, async () => {
  for (const scheme of ['light', 'dark']) {
    for (const width of [1469, 1012, 768, 400, 360]) {
      await on({ width, scheme }, async (tab: any) => {
        await scrollDown(tab);
        const got = await tab.evaluate(() => {
          const bar = document.querySelector('section');
          const box = bar!.getBoundingClientRect(), row = document.querySelector('.prr-nav-host')!.getBoundingClientRect();
          return { height: box.height, gap: Math.round(row.top - Math.max(...Array.from(bar!.querySelectorAll('button'), (b) => b.getBoundingClientRect().bottom))), wide: Math.round(row.width - box.width),
            sizes: Array.from(bar!.querySelectorAll(':scope > button'), (b) => b.getBoundingClientRect().height) };
        });
        assert.deepStrictEqual(got, { height: 60, gap: 0, wide: 0, sizes: [32, 32] }, width + ' ' + scheme);
        for (const name of ['Previous comment', 'Next comment']) assert.strictEqual(await nav(tab).getByRole('button', { name }).isVisible(), true, name + ' at ' + width);
        await shot(tab, 'bar-' + width + '-' + scheme);
      });
    }
  }
});

test('a status change keeps the focus, and Previous back to the top keeps it too', { skip: S.skip }, async () => {
  await on({ rows: rows().reverse() }, async (tab: any) => {
    await tab.evaluate(() => window.scrollTo(0, 700));
    const next = nav(tab).getByRole('button', { name: 'Next comment' });
    await next.focus();
    await tab.evaluate(async () => { window.fake.data.PRRC_1 = { status: 'improve' }; await self.PRR.block.refresh(); });
    assert.strictEqual(await focusName(tab), 'Next comment');
    await nav(tab).getByRole('button', { name: 'Previous comment' }).focus();
    await tab.evaluate(() => window.scrollTo(0, 0));
    await pass(tab, 400);
    assert.strictEqual(await focusName(tab), 'Previous comment');
    assert.strictEqual(await nav(tab).isVisible(), false);
    const strip = tab.locator('.prr-strip').getByRole('button', { name: 'Previous comment' });
    await strip.focus();
    await tab.evaluate(() => window.scrollTo(0, 900));
    await pass(tab, 400);
    assert.strictEqual(await focusName(tab), 'Previous comment');
    assert.strictEqual(await nav(tab).isVisible(), true);
  });
});

const menu = async (tab: any) => { await tab.locator('.prr-page-actions button[aria-haspopup]', { hasText: 'Review tools' }).click(); return tab.locator('.prr-menu:popover-open'); };
const offer = (tab: any, value: any) => tab.evaluate((v: any) => { (window as any).went = 0; self.PRR.walkthrough.offer = () => v; self.PRR.walkthrough.press = () => { (window as any).went += 1; }; self.PRR.block.redrawBar(); }, value);

test('the Actions menu offers the walkthrough in the words of its state', { skip: S.skip }, async () => {
  const states = [['none', 'Create walkthrough with AI', 'Explains the changes for you.'], ['waiting', 'Go to walkthrough', 'AI is writing it.'],
    ['failed', 'Go to walkthrough', 'It could not be made.'], ['done', 'Go to walkthrough', 'It is under the description.'], ['stale', 'Update walkthrough with AI', '2 new commits since it was made.']];
  for (const [state, label, hint] of states) {
    await on({ commands: 'missing', rows: rows().map((r) => Object.assign(r, { ai: false })) }, async (tab: any) => {
      await offer(tab, { state, since: 2 });
      const item = (await menu(tab)).locator('[role="menuitem"]', { hasText: label });
      assert.strictEqual(await item.textContent(), label + hint);
      await item.click();
      assert.strictEqual(await tab.evaluate(() => (window as any).went), 1);
    });
  }
  await on({}, async (tab: any) => {
    await offer(tab, null);
    assert.strictEqual(await (await menu(tab)).getByText(/walkthrough/i).count(), 0);
  });
});

test('the menu stays open when the bar is drawn again, and the delete dialog speaks in two sentences', { skip: S.skip }, async () => {
  await on({}, async (tab: any) => {
    const open = await menu(tab);
    await offer(tab, { state: 'done' });
    assert.strictEqual(await open.count(), 1);
    await tab.keyboard.press('Escape');
    await pass(tab, 200);
    assert.strictEqual(await (await menu(tab)).getByText('Go to walkthrough').count(), 1);
    await tab.locator('.prr-menu:popover-open').getByText('Delete all AI comments').click();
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

const many = (n: any) => rows((Array.from({ length: n - 20 }, (_, i) => Object.assign(rows()[0], { id: 100 + i, node_id: 'far' + i, thread: 'far' + i, path: 'src/menu/list.ts', line: 200 + i })) as any));
const widths = (part: any) => part.locator('.prr-fill').evaluateAll((l: any) => l.map((n: any) => n.getBoundingClientRect().width));
const strip = (tab: any) => tab.locator('.prr-strip');
const scrollDown = async (tab: any) => { await tab.evaluate(() => window.scrollTo(0, 700)); await nav(tab).waitFor(); await pass(tab, 300); };

test('over 24 comments the tracker is one line filled by share, above the files', { skip: S.skip }, async () => {
  await on({ rows: many(40) }, async (tab: any) => {
    await tab.evaluate(async () => { for (let i = 0; i < 10; i++) window.fake.data['far' + i] = { status: 'ready' }; window.fake.data.PRRC_1 = { status: 'improve' }; await self.PRR.block.refresh(); });
    const [improve, ready, rest] = await widths(strip(tab));
    const all = improve + ready + rest;
    assert.ok(Math.abs(improve / all - 1 / 40) < 0.02 && Math.abs(ready / all - 10 / 40) < 0.02, [improve, ready, rest].join());
    await scrollDown(tab);
    await nav(tab).getByRole('button', { name: 'Next comment' }).click();
    await pass(tab, 500);
    assert.match(await count(tab), /^\d+ of 40$/);
  });
});

test('a comment in a folded thread is landed on by its card, with no notice', { skip: S.skip }, async () => {
  await on({}, async (tab: any) => {
    await tab.evaluate(() => { (document.querySelector('#r1') as any)!.hidden = true; document.querySelector('#r1')!.before('Resolved'); });
    await strip(tab).getByRole('button', { name: 'Next comment' }).click();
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
    await strip(tab).getByRole('button', { name: 'Next comment' }).click();
    await pass(tab, 4000);
    assert.ok(Math.abs(await landed(tab, 15) - UNDER) <= 2);
    assert.strictEqual((await tab.locator('.prr-page-said').allTextContents()).join(''), '');
  });
});

test('looking for a file stops as soon as the reader presses something', { skip: S.skip }, async () => {
  const far = Object.assign(rows()[0], { id: 99, node_id: 'far', thread: 'far', path: 'src/zz.ts', line: 3 });
  await on({ rows: [far] }, async (tab: any) => {
    await tab.evaluate(() => { document.body.lastElementChild!.before(Object.assign(document.createElement('div'), { style: 'height:40000px' })); });
    await strip(tab).getByRole('button', { name: 'Next comment' }).click();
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
    assert.strictEqual(await count(tab), '19');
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

test('a first review that ends with no new comments makes the header menu say Run AI review again', { skip: S.skip }, async () => {
  await on({ rows: rows().map((r) => Object.assign(r, { ai: false })) }, async (tab: any) => {
    await tab.evaluate(() => { const send = chrome.runtime.sendMessage; chrome.runtime.sendMessage = (m, cb) => {
      if ((m as any)!.type === 'row.op') return (send as any)(m, cb);
      const reply = (window as any).done ? { ok: true, review: { id: 'rev-1' }, findings: [], next: null, total: 0 } : { ok: false, state: 'no-review' };
      if (cb) (cb as any)(reply); return Promise.resolve(reply);
    }; });
    await tab.evaluate(() => self.PRR.block.reviewEnded());
    assert.ok((await (await menu(tab)).textContent()).includes('Run AI review') && !(await tab.locator('.prr-menu:popover-open').textContent()).includes('again'));
    await tab.keyboard.press('Escape');
    await tab.evaluate(() => { (window as any).done = true; return self.PRR.block.reviewEnded(); });
    await pass(tab, 300);
    assert.ok((await (await menu(tab)).textContent()).includes('Run AI review again'));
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
const words = async (part: any) => (await part.textContent()).replace(/\s+/g, ' ').trim();

test('unresolved: swap from pending, one stop a thread in file order, round and back, without the resolved or outdated', { skip: S.skip }, async () => {
  await on({ rows: mixed() }, async (tab: any) => {
    await shot(tab, 'pending-and-unresolved');
    const swap = tab.locator('.prr-strip .prr-strip-swap[data-set="unresolved"]');
    assert.strictEqual(await swap.textContent(), 'Unresolved conversations13');
    assert.strictEqual(await swap.getAttribute('aria-current'), null);
    await swap.focus();
    const at = await tab.evaluate(() => window.scrollY);
    await tab.keyboard.press('Enter');
    await pass(tab, 300);
    assert.strictEqual(await swap.getAttribute('aria-current'), 'true');
    assert.strictEqual(await focusName(tab), 'Unresolved conversations13');
    assert.strictEqual(await tab.evaluate(() => window.scrollY), at, 'swapping does not move the page');
    assert.strictEqual(await words(tab.locator('.prr-strip-outdated')), '1 outdated conversation too.');
    await shot(tab, 'unresolved');
    await tab.locator('.prr-strip-next').click();
    await nav(tab).waitFor();
    const next = nav(tab).getByRole('button', { name: 'Next comment' });
    const seen = [];
    for (let i = 0; i < 13; i++) {
      if (i) await next.click();
      await pass(tab, 500);
      seen.push(Number((await words(nav(tab).locator('.prr-nav-count'))).split(' ')[0]));
      assert.ok(Math.abs(await landed(tab, 5 + seen[i]) - await under(tab)) <= 2, 'stop ' + seen[i]);
    }
    assert.deepStrictEqual(seen, Array.from({ length: 13 }, (_, i) => i % 12 + 1));
    assert.ok((await tab.locator('.prr-announce').textContent()).includes('Unresolved conversation 1 of 12. ' + PLAN[5].file + ', line ' + PLAN[5].line + '.'));
    await shot(tab, 'unresolved-landed');
  });
});

test('unresolved: resolving lowers the count without moving, and submitting turns pending into unresolved', { skip: S.skip }, async () => {
  await on({ rows: mixed() }, async (tab: any) => {
    await tab.locator('.prr-strip .prr-strip-swap:not([aria-current])').click();
    const at = await tab.evaluate(() => window.scrollY);
    await tab.evaluate(async () => { window.fake.rows.forEach((r: any) => { if (r.thread === 'T6') r.resolved = true; }); await self.PRR.block.refresh(); });
    await pass(tab, 300);
    assert.strictEqual(await tab.locator('.prr-strip .prr-strip-swap[data-set="unresolved"]').textContent(), 'Unresolved conversations12');
    assert.ok((await tab.locator('.prr-strip').textContent()).includes('11'));
    assert.strictEqual(await tab.evaluate(() => window.scrollY), at);
    await tab.evaluate(async () => { window.fake.rows.forEach((r: any) => { r.pending = false; }); await self.PRR.block.refresh(); });
    await pass(tab, 300);
    assert.strictEqual(await tab.locator('.prr-strip .prr-strip-swap:visible').count(), 0);
    assert.ok((await tab.locator('.prr-strip').textContent()).includes('16'));
  });
});

test('only outdated comments: words and a link, no buttons and no row', { skip: S.skip }, async () => {
  await on({ rows: rows().slice(0, 4).map((c) => posted(c, { outdated: true })) }, async (tab: any) => {
    assert.ok((await tab.locator('.prr-strip').textContent()).includes('4 unresolved conversations, all outdated.'));
    assert.strictEqual(await tab.locator('.prr-strip-first').count(), 1);
    assert.strictEqual(await tab.locator('.prr-strip button:visible').count(), 0);
    await tab.evaluate(() => window.scrollTo(0, 900));
    await pass(tab, 400);
    assert.strictEqual(await tab.locator('.prr-nav-host').count() ? await nav(tab).isVisible() : false, false);
    await shot(tab, 'only-outdated');
  });
});

test('the unresolved row is one line at every width, light and dark', { skip: S.skip }, async () => {
  for (const scheme of ['light', 'dark']) {
    for (const width of [1469, 1012, 768, 400, 360]) {
      await on({ width, scheme, rows: mixed() }, async (tab: any) => {
        await scrollDown(tab);
        assert.strictEqual(Math.round((await tab.locator('.prr-nav-host').boundingBox()).height), ROW, 'pending ' + width);
        await shot(tab, 'row-pending-' + width + '-' + scheme);
        await tab.evaluate(() => window.scrollTo(0, 0));
        await tab.locator('.prr-strip .prr-strip-swap:not([aria-current])').click();
        await scrollDown(tab);
        assert.strictEqual(Math.round((await tab.locator('.prr-nav-host').boundingBox()).height), ROW, 'unresolved ' + width);
        for (const name of ['Previous comment', 'Next comment']) assert.strictEqual(await nav(tab).getByRole('button', { name }).isVisible(), true);
        await shot(tab, 'row-unresolved-' + width + '-' + scheme);
      });
    }
  }
});

test('pressing GitHub\u2019s Resolve conversation reads the comments again, and our code never presses it', { skip: S.skip }, async () => {
  await on({ rows: mixed() }, async (tab: any) => {
    await tab.locator('.prr-strip .prr-strip-swap:not([aria-current])').click();
    await tab.evaluate(() => {
      const button = document.createElement('button');
      button.textContent = 'Resolve conversation';
      button.id = 'resolve';
      button.addEventListener('click', () => { window.fake.rows.forEach((r: any) => { if (r.thread === 'T6') r.resolved = true; }); });
      document.getElementById('r6')!.append(button);
    });
    assert.ok((await tab.locator('.prr-strip').textContent()).includes('12 unresolved'));
    await tab.locator('#resolve').click();
    await tab.locator('.prr-strip').getByText('11 unresolved conversations', { exact: false }).waitFor({ timeout: 8000 });
    assert.deepStrictEqual(await tab.evaluate(() => (window as any).pressed), ['toggle']);
  });
});

const AXE = process.env.PRR_AXE || path.join(S.EXT, 'node_modules', 'axe-core', 'axe.min.js');
test('both sets pass axe, strip and row, light and dark', { skip: S.skip || (fs.existsSync(AXE) ? false : 'axe-core is not installed') }, async () => {
  for (const scheme of ['light', 'dark']) {
    await on({ scheme, rows: mixed() }, async (tab: any) => {
      await tab.evaluate(fs.readFileSync(AXE, 'utf8'));
      const look = () => tab.evaluate(async () => (await window.axe.run({ include: ['.prr-strip-host', '.prr-nav-host'].filter((s) => document.querySelector(s)) },
        { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa'] })).violations.map((v: any) => v.id + ': ' + v.nodes.map((n: any) => n.target.join(' ') + ' ' + n.any.map((a: any) => a.message).join(' ')).join(', ')));
      for (const set of ['pending', 'unresolved']) {
        if (set === 'unresolved') { await tab.evaluate(() => window.scrollTo(0, 0)); await tab.locator('.prr-strip .prr-strip-swap:not([aria-current])').click(); }
        assert.deepStrictEqual(await look(), [], set + ' strip ' + scheme);
        await scrollDown(tab);
        assert.deepStrictEqual(await look(), [], set + ' row ' + scheme);
      }
    });
  }
});

test('a narrow row still says what it counts and switches sets, and the switch is announced and stays', { skip: S.skip }, async () => {
  await on({ width: 360, rows: rows().slice(0, 5).concat(posted(rows()[5])) .concat(posted(rows()[6])) }, async (tab: any) => {
    await scrollDown(tab);
    const counted = nav(tab).locator('.prr-nav-count'), swap = nav(tab).locator('.prr-strip-swap');
    assert.strictEqual((await counted.innerText()).trim(), '5 pending comments');
    assert.strictEqual(await swap.getAttribute('aria-label'), 'Pending 5: pending comments');
    await swap.focus();
    await tab.keyboard.press('Enter');
    const other = nav(tab).locator('[role="menuitemradio"][aria-checked="false"]');
    assert.ok((await other.textContent()).includes('Unresolved conversations'));
    await other.click();
    await pass(tab, 300);
    assert.strictEqual((await counted.innerText()).trim(), '2 unresolved conversations');
    assert.strictEqual(await focusName(tab), 'Unresolved 2: unresolved conversations');
    assert.strictEqual((await tab.locator('.prr-announce').textContent()), 'Showing 2 unresolved conversations.');
    assert.strictEqual(Math.round((await tab.locator('.prr-nav-host').boundingBox()).height), ROW);
  });
});

test('exactly one of the strip and the row shows at every scroll position, even with the row in use', { skip: S.skip }, async () => {
  await on({}, async (tab: any) => {
    // GitHub's bar may grow once it sticks
    for (const tall of [false, true]) {
      if (tall) await tab.addStyleTag({ content: 'section[class*="stickyHeader__"] { height: 90px !important; }' });
      const edge = await tab.evaluate(() => { window.scrollTo(0, 0); return document.querySelector('.prr-strip-host')!.getBoundingClientRect().bottom - document.querySelector('section')!.getBoundingClientRect().height; });
      for (const y of [0, edge - 20, edge - 1, edge + 1, edge + 20, 700, edge + 1, edge - 1, edge - 20, 0]) {
        await tab.evaluate((to: any) => window.scrollTo(0, to), y);
        await pass(tab, 150);
        const gone = await tab.evaluate(() => document.querySelector('.prr-strip-host')!.getBoundingClientRect().bottom <= document.querySelector('section')!.getBoundingClientRect().bottom);
        const row = await tab.locator('.prr-nav-host').count() && await nav(tab).isVisible();
        assert.strictEqual(!!row, gone, (tall ? 'tall bar ' : '') + 'at ' + y);
      }
    }
    await tab.evaluate(() => window.scrollTo(0, 700));
    await pass(tab, 200);
    await nav(tab).getByRole('button', { name: 'Next comment' }).focus();
    await nav(tab).hover();
    await tab.evaluate(() => window.scrollTo(0, 0));
    await pass(tab, 200);
    assert.strictEqual(await nav(tab).isVisible(), false);
    assert.strictEqual(await focusName(tab), 'Next comment');
  });
});

test('the chosen half of the switch is neutral, with no ring after a click', { skip: S.skip }, async () => {
  await on({ rows: mixed() }, async (tab: any) => {
    const chosen = tab.locator('.prr-strip .prr-strip-swap[aria-current="true"]');
    await chosen.click();
    const look = await chosen.evaluate((b: any) => { const s = getComputedStyle(b); return { border: s.borderTopColor, weight: s.fontWeight, outline: s.outlineStyle }; });
    assert.deepStrictEqual(look, { border: 'rgb(129, 139, 152)', weight: '600', outline: 'none' });
  });
});

test('the row stays on one line at every width, on a comment', { skip: S.skip }, async () => {
  for (const width of [360, 400, 480, 520, 580, 600, 700, 720, 900, 1012]) {
    await on({ width, rows: mixed() }, async (tab: any) => {
      await scrollDown(tab);
      await nav(tab).getByRole('button', { name: 'Next comment' }).click();
      await pass(tab, 400);
      assert.strictEqual(Math.round((await tab.locator('.prr-nav-host').boundingBox()).height), ROW, 'at ' + width);
    });
  }
});
