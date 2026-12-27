// Moving between pending comments on a made-up Files changed page: the strip, the controls on the sticky bar, Next and Previous.
// Headless only. Nothing here reaches GitHub: every request but the page itself is refused.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const S = require('./harness.js');

const OPEN = S.copyExtension();
const entry = JSON.parse(fs.readFileSync(path.join(S.EXT, 'manifest.json'), 'utf8')).content_scripts[0];
const CSS = fs.readFileSync(path.join(__dirname, 'fixtures', 'real-page.css'), 'utf8');
const SHOTS = process.env.PRR_SHOTS;

const FILES = ['src/cart/total.ts', 'src/cart/view.ts', 'src/menu/list.ts'];
const sha = (p) => crypto.createHash('sha256').update(p).digest('hex');
// 20 comments: 7, 7 and 6, the fifth one tall
const PLAN = [];
FILES.forEach((file, f) => { for (let i = 0; i < [7, 7, 6][f]; i++) PLAN.push({ n: PLAN.length + 1, file, line: 10 + i * 9 }); });

const thread = ({ n, file, line }) => `<tr class="diffLineRow__a"><td class="diffTextCell__a" data-diff-cell="text" data-diff-side="right" data-diff-line-key="b:${line}-l:null-r:${line}" data-line-anchor="diff-${sha(file)}R${line}" data-line-number="${line}">
  <code>const line${line} = ${line};</code><div class="markersWrapper__a"><div class="border"><div data-testid="review-thread"><div id="r${n}" data-marker-navigation-comment-id="PRRC_${n}" class="ReviewThreadContainer__a">
  <div data-testid="comment-header" class="ActivityHeaderContainer__a"><a data-testid="avatar-link">me</a> <span data-testid="pending-badge" class="prc-Label-Label">Pending</span></div>
  <div class="BodyHTMLContainer__a"><div><div class="markdown-body"><p>Comment ${n}</p>${n === 5 ? '<p>more</p>'.repeat(25) : ''}</div></div></div></div></div></div></div></td></tr>`;
const code = '<tr><td style="height:120px"><code>unchanged();</code></td></tr>';
const diff = (file, closed) => `<div class="diffEntry__a"><div id="diff-${sha(file)}" class="diffTargetable__a" role="region">
  <div class="diffHeaderWrapper__a"><div class="diff-file-header__a">
    <button type="button" aria-labelledby="t-${sha(file)}" class="toggle">v</button><span id="t-${sha(file)}" class="prc-TooltipV2-Tooltip-a">${closed ? 'Expand' : 'Collapse'} file</span>
    <h3><a href="#diff-${sha(file)}">${file}</a></h3><button type="button" class="lines" aria-label="Expand all lines: ${file}">lines</button></div></div>
  <table class="tableLayoutFixed__a"${closed ? ' hidden' : ''}><tbody>${PLAN.filter((c) => c.file === file).map((c) => code + thread(c)).join('')}${code}</tbody></table></div></div>`;

const page = ({ closed = '', without = [], classic = false } = {}) => `<!doctype html><html><head><meta charset="utf-8"><meta name="user-login" content="me"><style>${CSS}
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

function fake(arg) {
  const state = { data: {}, rows: arg.rows, commands: arg.commands };
  const answer = (m) => {
    if (m.type !== 'row.op') return { ok: false, state: 'no-review' };
    if (m.op === 'pr_comments') return { ok: true, viewer: 'me', author: 'sam', state: 'open', comments: state.rows, data: state.data, commands: state.commands };
    if (m.op === 'comment_save') { state.data[m.fields.node_id] = { status: m.fields.status }; return Object.assign({ ok: true }, m.fields); }
    if (m.op === 'delete_ai') return { ok: true, ids: state.rows.filter((r) => r.ai).map((r) => r.node_id), kept: 2 };
    return { ok: false, state: 'bad-op' };
  };
  const event = { addListener() {}, removeListener() {} };
  window.fake = state;
  const get = (keys, done) => { const out = keys && !Array.isArray(keys) && typeof keys === 'object' ? keys : {}; if (done) done(out); return Promise.resolve(out); };
  window.chrome = { runtime: { id: 'x', getURL: (p) => p, sendMessage: (m, cb) => { const r = answer(m); if (cb) cb(r); return Promise.resolve(r); }, onMessage: event, getManifest: () => ({ version: '0' }) },
    storage: { local: { get, set: async () => {} }, sync: { get, set: async () => {} }, onChanged: event } };
}

const rows = (extra = []) => PLAN.map((c) => ({ id: c.n, node_id: 'PRRC_' + c.n, author: 'me', mine: true, pending: true, body: 'Comment ' + c.n, ai: c.n === 1, thread: 'T' + c.n, resolved: false, path: c.file, line: c.line, old: false, outdated: false })).concat(extra);

let browser;
test.after(async () => { if (browser) await browser.close(); });

// moves the page's clock on in steps, with a real frame after each: scrolling and IntersectionObserver need one
const pass = async (tab, ms) => {
  const steps = Math.max(2, Math.ceil(ms / 400));
  for (let i = 0; i < steps; i++) { await tab.clock.runFor(Math.ceil(ms / steps)); await tab.waitForTimeout(20); }
};

async function on(options, run) {
  browser = browser || await S.playwright.chromium.launch({ executablePath: S.chromePath, headless: true });
  const ctx = await browser.newContext({ viewport: { width: options.width || 1469, height: 800 }, colorScheme: options.scheme || 'light' });
  try {
    const url = 'https://github.com/acme/widgets/pull/42/' + (options.suffix || 'changes');
    const tab = await ctx.newPage();
    if (!options.realTime) await tab.clock.install();
    const errors = [];
    tab.on('pageerror', (e) => errors.push(String(e)));
    await tab.route('**/*', (route) => (route.request().url() === url ? route.fulfill({ contentType: 'text/html', body: options.html || page(options) }) : route.abort()));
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

const shot = async (tab, name) => { if (SHOTS) await tab.screenshot({ path: path.join(SHOTS, name + '.png') }); };
const nav = (tab) => tab.locator('.prr-nav');
const press = async (tab, at) => { await tab.mouse.click(at.x, at.y); await pass(tab, 500); };
const centre = async (part) => { const b = await part.boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
// where the comment's thread landed, and the file it is in
const landed = (tab, n) => tab.evaluate((id) => {
  const top = document.getElementById('r' + id).closest('[data-testid="review-thread"]').getBoundingClientRect().top;
  return Math.round(top);
}, n);
const focusName = (tab) => tab.evaluate(() => { let at = document.activeElement; while (at.shadowRoot && at.shadowRoot.activeElement) at = at.shadowRoot.activeElement; return at.getAttribute('aria-label') || at.textContent.trim(); });
const count = (tab) => nav(tab).locator('.prr-nav-count').textContent();
const UNDER = 60 + 40 + 16;

test('the strip stands 16px above the first file, on both pages', { skip: S.skip }, async () => {
  const gap = (tab, file) => tab.evaluate((f) => document.querySelector(f).getBoundingClientRect().top - document.querySelector('.prr-strip-host').getBoundingClientRect().bottom, file);
  await on({}, async (tab) => { await shot(tab, 'strip'); assert.strictEqual(Math.round(await gap(tab, '.diffTargetable__a')), 16); });
  const mine = rows().slice(0, 1);
  await on({ suffix: 'files', html: S.fixture('classic-files-pending.html'), rows: mine.map((r) => Object.assign(r, { id: 1, path: 'x' })) }, async (tab) => {
    assert.strictEqual(Math.round(await gap(tab, '.file[data-tagsearch-path]')), 16);
  });
});

test('21 presses of Next without moving the pointer put every comment in view, and Previous goes back the same way', { skip: S.skip }, async () => {
  await on({}, async (tab) => {
    assert.strictEqual(await nav(tab).isVisible(), false, 'nothing on the bar while the strip shows');
    await tab.evaluate(() => window.scrollTo(0, 700));
    await nav(tab).waitFor();
    assert.strictEqual(await count(tab), '20 comments');
    const next = await centre(nav(tab).getByRole('button', { name: 'Next comment' }));
    const from = [];
    await press(tab, next);
    const first = Number((await count(tab)).split(' ')[0]);
    for (let i = 0; i < 21; i++) {
      if (i) await press(tab, next);
      const n = Number((await count(tab)).split(' ')[0]);
      from.push(n);
      const top = await landed(tab, n);
      assert.ok(Math.abs(top - UNDER) <= 2, 'comment ' + n + ' lands at ' + top);
      assert.strictEqual(await focusName(tab), 'Next comment');
      assert.strictEqual(await tab.locator('.prr-announce').textContent().then((t) => t.includes('Comment ' + n + ' of 20. ' + PLAN[n - 1].file + ', line ' + PLAN[n - 1].line + '. No status.')), true);
      if (i === 4) await shot(tab, 'landed');
    }
    assert.deepStrictEqual(from, Array.from({ length: 21 }, (_, i) => (first - 1 + i) % 20 + 1));
    const prev = await centre(nav(tab).getByRole('button', { name: 'Previous comment' }));
    for (let i = 1; i <= 21; i++) {
      await press(tab, prev);
      const n = (from[20] - 1 - i + 40) % 20 + 1;
      assert.strictEqual(await count(tab), n + ' of 20');
      assert.ok(Math.abs(await landed(tab, n) - UNDER) <= 2, 'comment ' + n);
    }
    assert.strictEqual(await focusName(tab), 'Previous comment');
  });
});

test('a closed file is opened by Expand file, and Expand all lines is never pressed', { skip: S.skip }, async () => {
  await on({ closed: FILES[1] }, async (tab) => {
    const next = tab.locator('.prr-strip').getByRole('button', { name: 'Next comment' });
    for (let i = 0; i < 8; i++) { await (i ? nav(tab).getByRole('button', { name: 'Next comment' }) : next).click(); await pass(tab, 600); }
    assert.strictEqual(await count(tab), '8 of 20');
    assert.deepStrictEqual(await tab.evaluate(() => window.pressed), ['toggle']);
    assert.ok(Math.abs(await landed(tab, 8) - UNDER) <= 2);
  });
});

test('a file GitHub has not loaded is not called old, and an outdated comment is', { skip: S.skip }, async () => {
  for (const [outdated, words, action] of [[false, 'GitHub has not loaded src/far.ts yet.', 'Try again'], [true, 'This comment is on an older version of the code.', 'See it on Conversation']]) {
    const far = Object.assign(rows()[0], { id: 99, node_id: 'far', thread: 'far', path: 'src/far.ts', line: 3, outdated });
    await on({ rows: [far] }, async (tab) => {
      await tab.locator('.prr-strip').getByRole('button', { name: 'Next comment' }).click();
      const said = tab.locator('.prr-page-said');
      await said.getByText(words).waitFor({ timeout: 9000 });
      assert.strictEqual(await said.getByRole('button', { name: action }).count(), 1);
    });
  }
});

test('the count in the bar leaves no hole beside the tracker, and stays put as its number changes width', { skip: S.skip }, async () => {
  await on({ width: 1280 }, async (tab) => {
    await tab.evaluate(() => window.scrollTo(0, 700));
    await nav(tab).waitFor();
    await pass(tab, 300);
    if (SHOTS) await nav(tab).screenshot({ path: path.join(SHOTS, 'bar.png') });
    const at = (words) => nav(tab).evaluate((n, text) => {
      const count = n.querySelector('.prr-nav-count');
      count.textContent = text;
      const range = document.createRange();
      range.selectNodeContents(count);
      const t = range.getBoundingClientRect(), box = count.getBoundingClientRect();
      return { before: t.left - n.querySelector('.prr-segments').getBoundingClientRect().right, after: n.querySelector('.prr-nav-arrows').getBoundingClientRect().left - t.right, box: [box.left, box.width] };
    }, words);
    const seen = [];
    for (const words of ['2 of 20', '9 of 20', '10 of 20', '20 of 20']) {
      const got = await at(words);
      seen.push(got);
      assert.ok(Math.abs(got.before - got.after) <= 1, words + ': ' + got.before + ' before, ' + got.after + ' after');
      assert.ok(got.before <= 17 && got.before >= 8, words + ': ' + got.before);
      assert.deepStrictEqual(got.box, seen[0].box, words);
    }
    await nav(tab).locator('.prr-nav-count').evaluate((n) => n.style.setProperty('--digits', 6));
    const [most, one] = [await at('120 of 120'), await at('1 of 120')];
    assert.deepStrictEqual(one.box, most.box);
    assert.ok(most.before >= 8 && one.before <= 21, most.before + ' and ' + one.before);
  });
});

test('the controls fit GitHub\u2019s bar at every width, light and dark', { skip: S.skip }, async () => {
  for (const scheme of ['light', 'dark']) {
    for (const width of [1469, 1280, 1012, 768, 400]) {
      await on({ width, scheme }, async (tab) => {
        await tab.evaluate(() => window.scrollTo(0, 700));
        await nav(tab).waitFor();
        await pass(tab, 300);
        const got = await tab.evaluate(() => {
          const bar = document.querySelector('section');
          const box = bar.getBoundingClientRect();
          return { height: box.height, over: bar.scrollWidth - bar.clientWidth, out: Array.from(bar.querySelectorAll(':scope > button')).filter((b) => b.getBoundingClientRect().right > box.right + 0.5).map((b) => b.textContent),
            sizes: Array.from(bar.querySelectorAll(':scope > button'), (b) => b.getBoundingClientRect().height) };
        });
        assert.deepStrictEqual(got, { height: 60, over: 0, out: [], sizes: [32, 32] }, width + ' ' + scheme);
        // the tracker is there wherever the arrows are
        assert.strictEqual(await nav(tab).getByRole('button', { name: 'Next comment' }).isVisible(), true, 'arrows at ' + width);
        assert.strictEqual(await nav(tab).locator('.prr-segments').isVisible(), true, 'tracker at ' + width);
        if (width >= 1360) assert.strictEqual(await nav(tab).locator('.prr-segment').count(), 20);
        await shot(tab, 'bar-' + width + '-' + scheme);
        await tab.evaluate(() => window.scrollTo(0, 0));
        await pass(tab, 300);
        assert.strictEqual(await tab.locator('.prr-page-actions').isVisible(), true, 'Actions is back with the strip');
        await shot(tab, 'strip-' + width + '-' + scheme);
      });
    }
  }
});

test('a status change keeps the focus, the segments are in page order, and Previous back to the top keeps it too', { skip: S.skip }, async () => {
  await on({ rows: rows().reverse() }, async (tab) => {
    await tab.evaluate(() => window.scrollTo(0, 700));
    const next = nav(tab).getByRole('button', { name: 'Next comment' });
    await next.focus();
    await tab.evaluate(async () => { window.fake.data.PRRC_1 = { status: 'improve' }; await self.PRR.block.refresh(); });
    assert.strictEqual(await focusName(tab), 'Next comment');
    const classes = await nav(tab).locator('.prr-segment').evaluateAll((l) => l.map((n) => n.className));
    assert.match(classes[0], /prr-segment-improve/);
    assert.strictEqual(classes.filter((c) => /improve/.test(c)).length, 1);
    await nav(tab).getByRole('button', { name: 'Previous comment' }).focus();
    await tab.evaluate(() => window.scrollTo(0, 0));
    await pass(tab, 400);
    assert.strictEqual(await focusName(tab), 'Previous comment');
    const strip = tab.locator('.prr-strip').getByRole('button', { name: 'Previous comment' });
    await strip.focus();
    await tab.evaluate(() => window.scrollTo(0, 900));
    await pass(tab, 400);
    assert.strictEqual(await focusName(tab), 'Previous comment');
    assert.strictEqual(await nav(tab).isVisible(), true);
  });
});

const menu = async (tab) => { await tab.locator('.prr-page-actions button[aria-haspopup]', { hasText: 'Actions' }).click(); return tab.locator('.prr-menu:popover-open'); };
const offer = (tab, value) => tab.evaluate((v) => { window.went = 0; self.PRR.walkthrough.offer = () => v; self.PRR.walkthrough.press = () => { window.went += 1; }; self.PRR.block.redrawBar(); }, value);

test('the Actions menu offers the walkthrough in the words of its state', { skip: S.skip }, async () => {
  const states = [['none', 'Create walkthrough with AI', 'Explains the changes for you.'], ['waiting', 'Go to walkthrough', 'AI is writing it'],
    ['failed', 'Go to walkthrough', 'It could not be made'], ['done', 'Go to walkthrough', 'Under the description'], ['stale', 'Update walkthrough with AI', '2 new commits since it was made']];
  for (const [state, label, hint] of states) {
    await on({ commands: 'missing', rows: rows().map((r) => Object.assign(r, { ai: false })) }, async (tab) => {
      await offer(tab, { state, since: 2 });
      const item = (await menu(tab)).locator('[role="menuitem"]').last();
      assert.strictEqual(await item.textContent(), label + hint);
      await item.click();
      assert.strictEqual(await tab.evaluate(() => window.went), 1);
    });
  }
  await on({}, async (tab) => {
    await offer(tab, null);
    assert.strictEqual(await (await menu(tab)).getByText(/walkthrough/i).count(), 0);
  });
});

test('the menu stays open when the bar is drawn again, and the delete dialog speaks in two sentences', { skip: S.skip }, async () => {
  await on({}, async (tab) => {
    const open = await menu(tab);
    await offer(tab, { state: 'done' });
    assert.strictEqual(await open.count(), 1);
    await tab.keyboard.press('Escape');
    await pass(tab, 200);
    assert.strictEqual(await (await menu(tab)).getByText('Go to walkthrough').count(), 1);
    await tab.locator('.prr-menu:popover-open').getByText('Delete all AI comments').click();
    const said = tab.locator('[data-prr-dialog]');
    await said.waitFor({ state: 'attached' });
    assert.ok((await said.getAttribute('data-prr-dialog')).includes('Comments you wrote or edited stay. 2 AI comments also stay. You edited them, or their review is no longer saved.'));
  });
});

test('pageActions.focus() puts the focus on the Actions button', { skip: S.skip }, async () => {
  await on({}, async (tab) => {
    await tab.evaluate(() => { document.activeElement.blur(); self.PRR.pageActions.focus(); });
    assert.strictEqual(await focusName(tab), 'Actions');
  });
});

const many = (n) => rows(Array.from({ length: n - 20 }, (_, i) => Object.assign(rows()[0], { id: 100 + i, node_id: 'far' + i, thread: 'far' + i, path: 'src/menu/list.ts', line: 200 + i })));
const widths = (part) => part.locator('.prr-fill').evaluateAll((l) => l.map((n) => n.getBoundingClientRect().width));
const strip = (tab) => tab.locator('.prr-strip');
const scrollDown = async (tab) => { await tab.evaluate(() => window.scrollTo(0, 700)); await nav(tab).waitFor(); await pass(tab, 300); };

test('over 24 comments the tracker is one line filled by share, on the bar and above the files', { skip: S.skip }, async () => {
  await on({ rows: many(40) }, async (tab) => {
    await tab.evaluate(async () => { for (let i = 0; i < 10; i++) window.fake.data['far' + i] = { status: 'ready' }; window.fake.data.PRRC_1 = { status: 'improve' }; await self.PRR.block.refresh(); });
    for (const part of [strip(tab), nav(tab)]) {
      if (part !== undefined && (await part.getAttribute('role')) === 'group') await scrollDown(tab);
      const [improve, ready, rest] = await widths(part);
      const all = improve + ready + rest;
      assert.ok(Math.abs(improve / all - 1 / 40) < 0.02 && Math.abs(ready / all - 10 / 40) < 0.02, [improve, ready, rest].join());
    }
    assert.strictEqual(await nav(tab).getByRole('img').getAttribute('aria-label'), '11 of 40 marked. 1 to improve, 10 ready.');
    await nav(tab).getByRole('button', { name: 'Next comment' }).click();
    await pass(tab, 500);
    assert.strictEqual(await nav(tab).locator('.prr-segment-mark').count(), 1);
  });
});

test('the tracker keeps its place on a narrow bar: a short line first, then Actions leaves', { skip: S.skip }, async () => {
  for (const width of [1012, 768, 400]) {
    await on({ width }, async (tab) => {
      await scrollDown(tab);
      const box = await nav(tab).locator('.prr-segments').boundingBox();
      assert.ok(box && box.width >= 63, width + ' ' + JSON.stringify(box));
    });
  }
});

test('a comment in a folded thread is landed on by its card, with no notice', { skip: S.skip }, async () => {
  await on({}, async (tab) => {
    await tab.evaluate(() => { document.querySelector('#r1').hidden = true; document.querySelector('#r1').before('Resolved'); });
    await strip(tab).getByRole('button', { name: 'Next comment' }).click();
    await pass(tab, 1500);
    assert.ok(Math.abs(await landed(tab, 1) - UNDER) <= 2, String(await landed(tab, 1)));
    assert.strictEqual((await tab.locator('.prr-page-said').allTextContents()).join(''), '');
  });
});

// GitHub draws the last file only when the reader nears the end, and there is no file tree
const lazy = (tab) => tab.evaluate(() => {
  const last = document.querySelectorAll('.diffEntry__a')[2], list = last.parentNode;
  last.remove();
  window.addEventListener('scroll', function near() {
    if (window.scrollY + window.innerHeight < document.documentElement.scrollHeight - 200) return;
    window.removeEventListener('scroll', near);
    setTimeout(() => list.append(last), 400);
  });
});

test('a file with no tree link is scrolled to until GitHub draws it', { skip: S.skip }, async () => {
  await on({ rows: rows().slice(14) }, async (tab) => {
    await lazy(tab);
    await strip(tab).getByRole('button', { name: 'Next comment' }).click();
    await pass(tab, 4000);
    assert.ok(Math.abs(await landed(tab, 15) - UNDER) <= 2);
    assert.strictEqual((await tab.locator('.prr-page-said').allTextContents()).join(''), '');
  });
});

test('looking for a file stops as soon as the reader presses something', { skip: S.skip }, async () => {
  const far = Object.assign(rows()[0], { id: 99, node_id: 'far', thread: 'far', path: 'src/zz.ts', line: 3 });
  await on({ rows: [far] }, async (tab) => {
    await tab.evaluate(() => { document.body.lastElementChild.before(Object.assign(document.createElement('div'), { style: 'height:40000px' })); });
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
  await on({}, async (tab) => {
    await tab.evaluate(() => { window.reads = 0; const send = chrome.runtime.sendMessage; chrome.runtime.sendMessage = (m, cb) => { if (m.op === 'pr_comments') window.reads++; return send(m, cb); }; });
    await scrollDown(tab);
    await tab.evaluate(() => document.querySelectorAll('.diffEntry__a')[2].remove());
    await pass(tab, 1000);
    assert.strictEqual(await tab.evaluate(() => window.reads), 0);
    await tab.evaluate(() => { window.fake.rows = window.fake.rows.filter((r) => r.id !== 2); document.getElementById('r2').closest('tr').remove(); });
    await pass(tab, 1500);
    assert.strictEqual(await count(tab), '19 comments');
    assert.strictEqual(await tab.evaluate(() => window.reads), 1);
    // gone from the page but still on GitHub: read once, not for ever
    await tab.evaluate(() => document.getElementById('r3').closest('tr').remove());
    await pass(tab, 2500);
    assert.strictEqual(await tab.evaluate(() => window.reads), 2);
  });
});

test('after a scroll by hand Next and Previous start from the screen, and our own scrolling is not one', { skip: S.skip }, async () => {
  await on({}, async (tab) => {
    await tab.addStyleTag({ content: 'html { scroll-behavior: smooth; }' });
    await scrollDown(tab);
    const press1 = async (name) => { await nav(tab).getByRole('button', { name }).click(); await pass(tab, 600); };
    await press1('Next comment');
    const first = Number((await count(tab)).split(' ')[0]);
    // the page shifts as it loads: something tall arrives above, and no scrolling by the reader
    await tab.evaluate(() => document.querySelector('header').append(Object.assign(document.createElement('div'), { style: 'height:900px' })));
    await pass(tab, 300);
    await press1('Next comment');
    assert.strictEqual(await count(tab), (first + 1) + ' of 20');
    await press1('Next comment');
    assert.strictEqual(await count(tab), (first + 2) + ' of 20');
    const toward = (n) => tab.evaluate((id) => window.scrollBy({ top: document.getElementById('r' + id).getBoundingClientRect().top - 130, behavior: 'instant' }), n);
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
  await on({ rows: rows().map((r) => Object.assign(r, { ai: false })) }, async (tab) => {
    await tab.evaluate(() => { const send = chrome.runtime.sendMessage; chrome.runtime.sendMessage = (m, cb) => {
      if (m.type === 'row.op' && m.op === 'pr_comments') return send(m, cb);
      const reply = window.done ? { ok: true, review: { id: 'rev-1' }, findings: [], next: null, total: 0 } : { ok: false, state: 'no-review' };
      if (cb) cb(reply); return Promise.resolve(reply);
    }; });
    await tab.evaluate(() => self.PRR.block.reviewEnded());
    assert.ok((await (await menu(tab)).textContent()).includes('Run AI review') && !(await tab.locator('.prr-menu:popover-open').textContent()).includes('again'));
    await tab.keyboard.press('Escape');
    await tab.evaluate(() => { window.done = true; return self.PRR.block.reviewEnded(); });
    await pass(tab, 300);
    assert.ok((await (await menu(tab)).textContent()).includes('Run AI review again'));
  });
});
