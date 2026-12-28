// The content scripts on GitHub's pages, with a fake chrome object in place of the extension and its helper.
// Headless only. Nothing here reaches GitHub: every request but the fixture itself is refused.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const S = require('./harness.ts');
const L = require('./layout.ts');

// the roots are closed in the build, so the specs load a copy with them open; one test loads the build's own files
const OPEN = S.copyExtension();
const manifest = JSON.parse(fs.readFileSync(path.join(S.EXT, 'manifest.json'), 'utf8'));
const entry = manifest.content_scripts[0];
const PAGES = [
  ['new Files changed', 'react-pending-real.html', '/changes'],
  ['classic Files changed', 'classic-files-pending.html', '/files'],
  ['Conversation', 'real-conversation.html', ''],
  ['one comment on new Files changed', 'react-changes.html', '/changes']
];

function fake(rows: any) {
  const state: any = { rows, saved: [], deletes: [], data: {} };
  const answer = (m: any) => {
    if (m.keys && state.review) return state.review;
    if (m.type !== 'row.op') return { ok: false, state: 'no-review' };
    if (m.op === 'pr_comments') return { ok: true, viewer: 'me', author: 'me', state: 'open', comments: state.rows, data: state.data, commands: 'ok' };
    if (m.op === 'comment_save') { state.saved.push(m.fields); state.data[m.fields.node_id] = Object.assign({}, state.data[m.fields.node_id], m.fields); return Object.assign({ ok: true }, state.data[m.fields.node_id]); }
    if (m.op === 'delete_ai') {
      if (!m.fields.ids) return { ok: true, ids: state.rows.filter((r: any) => r.pending && r.ai).map((r: any) => r.node_id), kept: 0 };
      state.deletes.push(m.fields.ids);
      return { ok: true, deleted: m.fields.ids.length, failed: [], kept: 0 };
    }
    return { ok: false, state: 'bad-op' };
  };
  const event = { addListener() {}, removeListener() {} };
  const get = (keys: any, done: any) => { if (keys === 'prr.consent') { const said = { [keys]: { version: 1 } }; if (done) done(said); return Promise.resolve(said); } const out = keys && !Array.isArray(keys) && typeof keys === 'object' ? keys : {}; if (done) done(out); return Promise.resolve(out); };
  window.fake = state;
  (window as any).chrome = {
    runtime: { id: 'fake', sendMessage: async (m: any) => answer(m), getManifest: () => ({}), onMessage: event, getURL: (p: any) => p },
    storage: { local: { get, set: async () => {} }, sync: { get, set: async () => {} }, onChanged: event }
  };
}

const row = (n: number, extra?: any) => Object.assign({ id: n, node_id: 'N' + n, author: 'sam-k', mine: false, pending: false, body: 'Comment ' + n, ai: false, thread: 'T' + n, resolved: false, path: 'src/a.ts', line: n, old: false }, extra);

async function withPage(browser: any, fixture: any, suffix: any, run: any, extra = '', from = OPEN) {
  const ctx = await browser.newContext({ permissions: ['clipboard-read', 'clipboard-write'], viewport: { width: 1280, height: 900 } });
  try {
    const url = 'https://github.com/acme/widgets/pull/42' + suffix;
    const page = await ctx.newPage();
    const errors: any[] = [];
    page.on('pageerror', (e: any) => errors.push(String(e)));
    await page.route('**/*', (route: import('playwright').Route) => (route.request().url() === url ? route.fulfill({ contentType: 'text/html', body: extra + S.fixture(fixture) }) : route.abort()));
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.evaluate('(' + fake + ')([])');
    // the rows are the page's own comments: the first is your pending AI comment, the rest are someone else's
    for (const file of entry.js) await page.addScriptTag({ content: fs.readFileSync(path.join(from, file), 'utf8') });
    for (const file of entry.css) await page.addStyleTag({ content: fs.readFileSync(path.join(from, file), 'utf8') });
    const found = await page.evaluate(() => self.PRR.block.onPage().map((p) => ({ id: p.id, nodeId: p.nodeId, issue: p.issue })));
    const rows = found.map((p: any, at: any) => row(Number(p.id) || at + 1, Object.assign({ node_id: p.nodeId || 'N' + p.id }, at === 0 && !p.issue ? { mine: true, pending: true, ai: true, author: 'me' } : {}, p.issue ? { thread: '', path: '', line: null } : {})));
    await page.evaluate(async (list: any) => { window.fake.rows = list; self.PRR.block.reset(); self.PRR.loop.schedule(); }, rows);
    await page.waitForTimeout(900);
    await run(page, rows);
    assert.deepStrictEqual(errors, []);
  } finally { await ctx.close(); }
}

let browser: any;
const launch = async () => browser || (browser = await S.playwright.chromium.launch({ executablePath: S.chromePath, headless: true }));
test.after(async () => { if (browser) await browser.close(); });

for (const [name, fixture, suffix] of PAGES) {
  test(name + ': each comment gets one block, and drawing twice makes no second', { skip: S.skip }, async () => {
    await withPage(await launch(), fixture, suffix, async (page: import('playwright').Page, rows: any) => {
      assert.ok(rows.length, 'the fixture has comments');
      const count = () => page.evaluate(() => Array.from(document.querySelectorAll('[data-prr-block]'), (n) => (n as HTMLElement).dataset.prrBlock));
      const first = await count();
      assert.strictEqual(new Set(first).size, first.length);
      assert.strictEqual(first.length, rows.length, 'state ' + await page.evaluate(() => JSON.stringify(document.documentElement.dataset)));
      await page.evaluate(async () => { await self.PRR.block.apply(self.PRR.anchors.pageContext()!); });
      assert.deepStrictEqual(await count(), first);
      assert.strictEqual(await page.locator('[data-prr-block][aria-hidden]').count(), 0);
      assert.deepStrictEqual(await page.evaluate(placed), []);
    });
  });
}

// every block that is not right after its comment's text, or outside its card
function placed() {
  const wrong: any[] = [];
  self.PRR.block.onPage().forEach((p) => {
    const node = p.container.querySelector('[data-prr-block]:not(.prr-thread)') || (p.container.nextElementSibling && p.container.nextElementSibling.closest('[data-prr-block]:not(.prr-thread)'));
    if (!node) return;
    let before = node.previousElementSibling;
    while (before && before.hasAttribute('data-prr-points')) before = before.previousElementSibling;
    const table = p.bodyEl!.tagName === 'TD' ? p.bodyEl!.closest('table') : null;
    if (before !== (p.issue ? table || p.bodyEl : self.PRR.anchors.comments.after(p.comment))) wrong.push(p.id + ' is after ' + (before && before.className));
    const card = p.container.closest('[data-marker-id], .timeline-comment, .js-comments-holder');
    if (!card) return;
    const c = card.getBoundingClientRect(), b = node.getBoundingClientRect();
    if (b.width && (b.left < c.left || b.right > c.right + 0.5 || b.top < c.top || b.bottom > c.bottom + 0.5)) wrong.push(p.id + ' is outside its card');
  });
  return wrong;
}
const enter = (page: import('playwright').Page, hidden: any) => page.evaluate((h: any) => document.querySelectorAll('[data-inline-markers][aria-hidden], [data-inline-markers] [aria-hidden]:not(svg):not([data-component="Tooltip"]):not([data-prr-block])').forEach((n) => n.setAttribute('aria-hidden', h)), String(hidden));
const tabStops = (page: import('playwright').Page) => page.locator('[data-prr-block] button:not(.prr-menu button)').evaluateAll((l: any) => l.map((b: any) => b.getAttribute('tabindex')));
const shot = async (page: import('playwright').Page, name: string, clip: any) => {
  if (!process.env.PRR_SHOTS) return;
  fs.mkdirSync(process.env.PRR_SHOTS, { recursive: true });
  for (const [scheme, width] of [['light', 1280], ['dark', 1280], ['dark', 400]]) {
    await page.emulateMedia({ colorScheme: scheme as any });
    await page.setViewportSize({ width: width as number, height: 900 });
    await page.locator(clip).first().screenshot({ path: path.join(process.env.PRR_SHOTS, name + '-' + scheme + '-' + width + '.png') });
  }
  await page.setViewportSize({ width: 1280, height: 900 });
};

test('a thread with a reply box: a comment with nothing under it gets no block, and the one row of the thread is after the reply strip', { skip: S.skip }, async () => {
  await withPage(await launch(), 'classic-files-pending.html', '/files', async (page: import('playwright').Page) => {
    const found = await page.evaluate(async () => {
      const p = self.PRR.block.onPage().find((one) => !one.issue);
      const card = p!.container.closest('.js-resolvable-timeline-thread-container, .js-inline-comments-container, .js-line-comments');
      const reactions = document.createElement('div');
      reactions.className = 'made-reactions';
      p!.container.append(reactions);
      const reply = document.createElement('div');
      reply.className = 'inline-comment-form-container';
      card!.append(reply);
      self.PRR.block.redraw();
      await new Promise((r) => setTimeout(r, 400));
      return { inComment: p!.container.querySelectorAll('[data-prr-block]').length, rows: card!.querySelectorAll('.prr-thread').length, after: card!.querySelector('.prr-thread')!.previousElementSibling === reply, inStrip: reply.querySelectorAll('[data-prr-block]').length };
    });
    assert.deepStrictEqual(found, { inComment: 0, rows: 1, after: true, inStrip: 0 });
  });
});

const REACT = ['react-pending-real.html', '/changes'];
const onReact = async (run: any) => (withPage as any)(await launch(), ...REACT, run);

test('new Files changed: the buttons are in the card from the first paint and never move', { skip: S.skip }, async () => {
  await onReact(async (page: import('playwright').Page) => {
    const card = page.locator('[data-marker-id]').first();
    const button = card.locator('[data-prr-block] .prr-actions > .prr-anchor:last-child > button').first();
    const where = async () => { const b = await button.boundingBox(), c = await card.boundingBox(); return [Math.round(c!.x + c!.width - b!.x - b!.width), Math.round(b!.y - c!.y)]; };
    await L.inside(card, { button }, 8);
    const first = await where();
    const same = async (when: any) => { await page.waitForTimeout(150); assert.deepStrictEqual(await where(), first, when); assert.deepStrictEqual(await page.evaluate(placed), [], when); };
    await shot(page, 'react', '[data-marker-id]');
    await same('screenshots');
    await enter(page, false);
    await same('entered');
    await button.click();
    await page.locator('.prr-menu:popover-open [role^="menuitem"]', { hasText: 'Ready' }).click();
    await page.waitForFunction(() => window.fake.saved.length === 1);
    await same('status saved');
    await page.evaluate(() => { const at = self.PRR.block.onPage()[0]; self.PRR.actions.items(self.PRR.block.hit(at.container)!).find((i) => i.key === 'note')!.run(); });
    await page.locator('.prr-note textarea').waitFor();
    await page.keyboard.press('Escape');
    await page.locator('.prr-note button', { hasText: 'Cancel' }).click().catch(() => {});
    await enter(page, true);
    await same('left again');
  });
});

test('new Files changed: hidden, our buttons are no Tab stop; entered, they are', { skip: S.skip }, async () => {
  await onReact(async (page: import('playwright').Page) => {
    const hidden = await tabStops(page);
    assert.ok(hidden.length && hidden.every((t: any) => t === '-1'), JSON.stringify(hidden));
    if (process.env.PRR_AXE) {
      await page.addScriptTag({ path: process.env.PRR_AXE });
      const faults = await page.evaluate(async () => (await self.axe.run(document, { runOnly: { type: 'rule', values: ['aria-hidden-focus'] } })).violations.flatMap((v: any) => v.nodes.map((n: any) => String(n.target))));
      assert.deepStrictEqual(faults.filter((f: any) => f.includes('prr')), []);
    }
    await enter(page, false);
    await page.waitForTimeout(150);
    assert.ok((await tabStops(page)).every((t: import('node:test').TestContext) => t === null));
    await enter(page, true);
    await page.waitForTimeout(150);
    assert.ok((await tabStops(page)).every((t: any) => t === '-1'));
  });
});

test('several comments on one line: each keeps its own block, in order', { skip: S.skip }, async () => {
  await onReact(async (page: import('playwright').Page) => {
    await page.evaluate(async () => {
      const first = self.PRR.block.onPage()[0].container;
      document.querySelectorAll('[data-prr-block], .prr-label-ai').forEach((n) => n.remove());
      let at: any = first;
      ['901', '902'].forEach((n) => {
        const copy = at.cloneNode(true);
        (copy as HTMLElement).id = 'r' + n;
        (copy as HTMLElement).setAttribute('data-marker-navigation-comment-id', 'N' + n);
        at.after(copy);
        at = copy;
      });
      const mine = window.fake.rows[0];
      window.fake.rows.push(...[901, 902].map((n) => Object.assign({}, mine, { id: n, node_id: 'N' + n })));
      window.fake.rows.forEach((r: any) => { window.fake.data[r.node_id] = { note: 'mine' }; });     // something of its own under each comment
      self.PRR.block.reset();
      await self.PRR.block.apply(self.PRR.anchors.pageContext()!);
    });
    const order = () => page.evaluate(() => Array.from(document.querySelectorAll('[data-prr-block]:not(.prr-thread)'), (n) => (n.parentElement!.id === 'r' + (n as HTMLElement).dataset.prrBlock || n.parentElement!.dataset.markerNavigationCommentId === (n as HTMLElement).dataset.prrBlock ? 'own' : 'stray')));
    const ids = () => page.evaluate(() => Array.from(document.querySelectorAll('[data-prr-block]:not(.prr-thread)'), (n) => (n as HTMLElement).dataset.prrBlock));
    const before = await ids();
    assert.ok((await order()).every((o: any) => o === 'own'), JSON.stringify(await order()));
    await enter(page, false);
    await page.locator('[data-prr-block] button', { hasText: 'Set status' }).first().click();
    await page.locator('.prr-menu:popover-open [role^="menuitem"]').first().click();
    await page.waitForFunction(() => window.fake.saved.length === 3);     // one row of buttons, so one status for all three
    assert.deepStrictEqual(await ids(), before);
    assert.ok((await order()).every((o: any) => o === 'own'));
  });
});

test('the label and the block come back when GitHub draws the header or the text again', { skip: S.skip }, async () => {
  await onReact(async (page: import('playwright').Page) => {
    const again = () => page.evaluate(async () => { await self.PRR.block.apply(self.PRR.anchors.pageContext()!); });
    await page.evaluate(() => document.querySelector('.prr-label-ai')!.remove());
    await again();
    assert.strictEqual(await page.locator('.prr-label-ai').count(), 1);
    await page.evaluate(() => { const old = document.querySelector('[class*="ReviewThreadWrapper__"]'); const fresh = old!.cloneNode(true); (fresh as HTMLElement).querySelectorAll('[data-prr-block]').forEach((n: any) => n.remove()); old!.replaceWith(fresh); });
    await again();
    assert.deepStrictEqual(await page.evaluate(placed), []);
  });
});

for (const [name, fixture, suffix] of [['new', ...REACT], ['classic', 'classic-files-pending.html', '/files'], ['classic card', 'classic-menu-conversation.html', '']]) {
  test(name + ' header: the author, AI review, Pending, then the three dots', { skip: S.skip }, async () => {
    await withPage(await launch(), fixture, suffix, async (page: import('playwright').Page) => {
      await enter(page, false);
      const label = page.locator('.prr-label-ai').first();
      const card = page.locator('.prr-label-ai').first().locator('xpath=ancestor::*[@id][1]');
      const pending = card.locator('[data-testid="pending-badge"], [title="Label: Pending"], .Label').first();
      const dots = card.locator('[data-testid="comment-header-hamburger"], .timeline-comment-actions summary').first();
      if (fixture === 'classic-files-pending.html') return assert.strictEqual(await label.count(), 1);
      const check = async () => {
        const author = card.locator('a[data-testid="avatar-link"]:visible, a.author').filter({ hasText: /\S/ }).first();
        await L.inOrder({ author, label, pending, dots });
        const p = await pending.boundingBox(), l = await label.boundingBox();
        assert.ok(Math.abs(l!.y + l!.height / 2 - p!.y - p!.height / 2) <= 1, 'centre lines');
      };
      await check();
      await shot(page, 'header-' + name.replace(' ', '-'), fixture.startsWith('react') ? '[data-marker-id]' : '.js-comments-holder');
    });
  });
}

for (const width of [1280, 400]) {
  test('Conversation: a general comment\u2019s buttons are 16px inside its card at ' + width, { skip: S.skip }, async () => {
    await withPage(await launch(), 'real-conversation.html', '', async (page: import('playwright').Page) => {
      await page.setViewportSize({ width, height: 900 });
      const card = page.locator('#issuecomment-1 .timeline-comment');
      await L.inside(card, { button: card.locator('[data-prr-block] button', { hasText: 'Copy prompt' }) }, 16);
      assert.strictEqual(await page.locator('tr [data-prr-block]').count(), 0);
      if (width === 1280) await shot(page, 'conversation', '#issuecomment-1');
    });
  });
}

test('a closed convention box stays closed when the status changes, and a title is never also the text', { skip: S.skip }, async () => {
  await onReact(async (page: import('playwright').Page) => {
    await enter(page, false);
    const draw = (words: string) => page.evaluate(async (convention: any) => {
      self.PRR.block.reset();
      window.fake.review = { ok: true, review: { key: 'k1' }, findings: [{ id: 'f1', convention: 'One import a file', convention_text: convention }] };
      window.fake.rows[0].review = 'k1';
      window.fake.rows[0].finding = 'f1';
      await self.PRR.block.apply(self.PRR.anchors.pageContext()!);
    }, words);
    const block = page.locator('[data-prr-block]').first();
    const head = block.locator('.prr-convention-head');
    await draw('One import a file');
    assert.strictEqual((await block.locator('.prr-convention').textContent())!.split('One import a file').length, 2);
    await draw('Import one thing from each file.');
    if (await head.getAttribute('aria-expanded') === 'true') await head.click();
    await page.locator('.prr-thread .prr-actions > .prr-anchor:last-child > button').first().click();
    await page.locator('.prr-menu:popover-open [role^="menuitem"]', { hasText: 'Ready' }).click();
    await page.waitForFunction(() => window.fake.saved.length === 1);
    await page.waitForTimeout(150);
    assert.strictEqual(await head.getAttribute('aria-expanded'), 'false');
  });
});

// GitHub's own review button, which Actions stands before
const TOOLBAR = '<div class="diffbar"><div class="diffbar-item"><button type="button" class="js-reviews-toggle">Review changes</button></div></div>';
// the bar that stays at the top, which holds the tracker
const BAR = '<div class="pr-toolbar"><div class="diffbar"><div class="pr-review-tools"><button type="button" class="js-reviews-toggle">Review changes</button></div></div></div>';

// the element with the focus, however many shadow roots it is inside
const focused = () => { let at = document.activeElement; while (at!.shadowRoot && at!.shadowRoot.activeElement) at = at!.shadowRoot.activeElement; return at!.textContent.trim(); };

test('by keyboard: menus are popovers, the delete dialog is modal, Cancel has focus and focus returns', { skip: S.skip }, async () => {
  await withPage(await launch(), 'classic-files-pending.html', '/files', async (page: import('playwright').Page) => {
    const actions = page.locator('.prr-page-actions button[aria-haspopup]', { hasText: 'Review tools' });
    await actions.focus();
    await page.keyboard.press('ArrowDown');
    assert.strictEqual(await page.locator('.prr-menu:popover-open').count(), 1);
    assert.strictEqual(await actions.getAttribute('aria-expanded'), 'true');
    assert.match(await page.evaluate(focused), /Run AI review/);
    await page.keyboard.press('End');
    assert.match(await page.evaluate(focused), /Preferences/);
    await page.keyboard.press('ArrowUp');
    assert.match(await page.evaluate(focused), /Delete all AI comments/);
    await page.keyboard.press('End');
    // each section is a group named by its heading
    assert.strictEqual(await page.locator('.prr-menu:popover-open').getByRole('group', { name: 'Better Code Review' }).count(), 1);
    // the pointer takes the lit row with it, so one row is highlighted at a time
    const rows = page.locator('.prr-menu:popover-open [role="menuitem"]');
    await rows.first().hover();
    assert.deepStrictEqual(await rows.evaluateAll((l: any) => l.map((r: any) => getComputedStyle(r).backgroundColor !== 'rgba(0, 0, 0, 0)')), (await rows.all()).map((_: unknown, i: number) => i === 0));
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Escape');
    assert.strictEqual(await page.locator('.prr-menu:popover-open').count(), 0);
    assert.strictEqual(await actions.getAttribute('aria-expanded'), 'false');
    assert.strictEqual(await page.evaluate(focused), 'Review tools');

    // the dialog is in a closed shadow root: its state shows on the host
    const host = page.locator('[data-prr-confirm]');
    const openDialog = async () => { await page.keyboard.press('Enter'); await page.keyboard.press('End'); await page.keyboard.press('ArrowUp'); await page.keyboard.press('Enter'); await host.waitFor({ state: 'attached' }); };
    for (const close of ['Enter', 'Escape']) {
      await openDialog();
      await page.keyboard.press(close);                     // Enter presses Cancel, which has the first focus
      await host.waitFor({ state: 'detached' });
      assert.strictEqual(await page.evaluate(focused), 'Review tools');
    }
    await openDialog();
    await page.mouse.click(10, 10);                         // the backdrop cancels
    await host.waitFor({ state: 'detached' });
    assert.deepStrictEqual(await page.evaluate(() => window.fake.deletes), []);
    await actions.focus();
    await openDialog();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await host.waitFor({ state: 'detached' });
    assert.strictEqual(await page.evaluate(() => window.fake.deletes.length), 1);
  }, TOOLBAR);
});

test('Set status saves, shows the count, and Copy prompt puts the text on the clipboard', { skip: S.skip }, async () => {
  await withPage(await launch(), 'classic-files-pending.html', '/files', async (page: import('playwright').Page) => {
    await page.locator('[data-prr-block] button', { hasText: 'Set status' }).first().click();
    await page.locator('.prr-menu:popover-open [role^="menuitem"]', { hasText: 'Needs work' }).click();
    await page.waitForFunction(() => window.fake.saved.length === 1);
    assert.match((await page.locator('.prr-tracker .prr-track-cell').first().getAttribute('aria-label'))!, /^Comment 1 of \d+, needs work/);
    await page.locator('[data-prr-block] button', { hasText: 'Copy prompt' }).first().click();
    await page.locator('.prr-menu:popover-open [role="menuitem"]', { hasText: 'Address this comment' }).click();
    await page.waitForFunction(async () => (await navigator.clipboard.readText()).startsWith('This is a review comment'));
    assert.match(await page.evaluate(() => navigator.clipboard.readText()), /^This is a review comment on acme\/widgets #42\.\nWork on the branch/);
  }, BAR);
});

// a saved review and a note for the first comment, which is your pending AI comment
const secrets = async (list: any) => {
  const mine = Object.assign(list[0], { review: 'k1', finding: 'f1' });
  window.fake.review = { ok: true, review: { key: 'k1' }, findings: [{ id: 'f1', convention: 'SECRET-TITLE', convention_text: 'SECRET-CONVENTION' }] };
  window.fake.data[mine.node_id] = { note: 'SECRET-NOTE', status: 'improve' };
  window.fake.rows = list;
  self.PRR.block.reset();
  await self.PRR.block.apply(self.PRR.anchors.pageContext()!);
  const comment = self.PRR.block.onPage()[0].container;
  self.PRR.actions.items(self.PRR.block.hit(comment)!).find((item) => item.key === 'note')!.run();
};

test('a finding of another review is not read as this comment\u2019s convention', { skip: S.skip }, async () => {
  await withPage(await launch(), 'classic-files-pending.html', '/files', async (page: import('playwright').Page, rows: any) => {
    await page.evaluate(async (list: any) => {
      Object.assign(list[0], { review: 'old-deleted', finding: 'f1' });
      window.fake.review = { ok: true, review: { key: 'k1' }, findings: [{ id: 'f1', convention: 'Another title', convention_text: 'Another convention' }] };
      window.fake.rows = list;
      self.PRR.block.reset();
      await self.PRR.block.apply(self.PRR.anchors.pageContext()!);
    }, rows);
    await page.locator('[data-prr-block] button', { hasText: 'Set status' }).first().waitFor();
    assert.strictEqual(await page.locator('.prr-convention').count(), 0);
  });
});

test('as shipped, a script of the page finds no private note and no convention text', { skip: S.skip }, async () => {
  await withPage(await launch(), 'classic-files-pending.html', '/files', async (page: import('playwright').Page, rows: any) => {
    await page.evaluate(secrets, rows);
    await page.waitForTimeout(300);
    const seen = await page.evaluate(() => {
      const hosts = Array.from(document.querySelectorAll('[data-prr-block], .prr-page-actions, .prr-tracker-host'));
      return {
        hosts: hosts.length, roots: hosts.filter((host) => host.shadowRoot).length, inside: hosts.map((host) => host.textContent + host.innerHTML).join(''),
        text: document.body.textContent, html: document.documentElement.outerHTML,
        parts: document.querySelectorAll('.prr-textarea, .prr-convention, .prr-note, .prr-menu, .prr-track-cell').length,
        values: Array.from(document.querySelectorAll('textarea, input'), (box) => (box as HTMLInputElement).value).join('')
      };
    });
    assert.ok(seen.hosts >= 2, 'something is drawn');
    assert.deepStrictEqual([seen.roots, seen.inside, seen.parts], [0, '', 0]);
    for (const secret of ['SECRET-TITLE', 'SECRET-CONVENTION', 'SECRET-NOTE']) assert.ok(![seen.text, seen.html, seen.values].some((s) => s.includes(secret)), secret);
  }, '', S.copyExtension({ asShipped: true }));
});

test('the same page with the roots open does hold them', { skip: S.skip }, async () => {
  await withPage(await launch(), 'classic-files-pending.html', '/files', async (page: import('playwright').Page, rows: any) => {
    await page.evaluate(secrets, rows);
    assert.match(await page.locator('.prr-convention').first().textContent(), /SECRET-TITLE.*SECRET-CONVENTION/);
    assert.strictEqual(await page.locator('.prr-note textarea').inputValue(), 'SECRET-NOTE');
  });
});

const FILES = ['classic-files-pending.html', '/files'];
const onFiles = async (run: any) => (withPage as any)(await launch(), ...FILES, run, TOOLBAR);
// the fake helper with one more answer: what start_review says, and each thing asked of the worker
const hear = (page: import('playwright').Page, started: any) => page.evaluate((reply: any) => {
  const before = window.chrome.runtime.sendMessage;
  window.asked = [];
  window.chrome.runtime.sendMessage = async (m: any) => { window.asked.push(m!.fields && m!.fields.cached ? 'cached read' : m!.op || m!.type); return m!.op === 'start_review' ? reply : before(m); };
}, started);
const choose = async (page: import('playwright').Page, name: string) => {
  await page.locator('.prr-page-actions button[aria-haspopup]', { hasText: 'Review tools' }).click();
  await page.locator('.prr-menu:popover-open [role="menuitem"]', { hasText: name }).click();
};
const said = (page: import('playwright').Page) => page.locator('.prr-page-said');
// the dialog is in a closed root: Cancel has the focus, and its action is one Tab away
const confirmIt = async (page: import('playwright').Page) => { await page.locator('[data-prr-confirm]').waitFor({ state: 'attached' }); await page.keyboard.press('Tab'); await page.keyboard.press('Enter'); };
const openNote = (page: import('playwright').Page) => page.evaluate(() => {
  const at = self.PRR.block.onPage()[0];
  self.PRR.actions.items(self.PRR.block.hit(at.container)!).find((item) => item.key === 'note')!.run();
});

test('Run AI review asks first, and Cancel starts nothing', { skip: S.skip }, async () => {
  await onFiles(async (page: import('playwright').Page) => {
    await hear(page, { ok: true, started: true });
    await choose(page, 'Run AI review');
    const host = page.locator('[data-prr-confirm]');
    await host.waitFor({ state: 'attached' });
    await page.keyboard.press('Enter');
    await host.waitFor({ state: 'detached' });
    assert.ok(!(await page.evaluate(() => window.asked)).includes('start_review'));
    await choose(page, 'Run AI review');
    await confirmIt(page);
    await page.waitForFunction(() => window.asked.includes('start_review'));
    assert.match(await said(page).textContent(), /AI review running\./);
  });
});

test('a review that ends partial says so on Files changed, never that it finished', { skip: S.skip }, async () => {
  await onFiles(async (page: import('playwright').Page) => {
    await page.evaluate(() => {
      const before = window.chrome.runtime.sendMessage;
      let polls = 0;
      (self.PRR.config as any).rowPollMs = 100;
      window.chrome.runtime.sendMessage = async (m: any) => (m!.op === 'start_review' ? { ok: true, started: true }
        : m!.op === 'review_status' ? { ok: true, commands: 'ok', running: polls++ ? null : { stage: 'Reading' }, last: polls > 1 ? { state: 'partial' } : null } : before(m));
    });
    await choose(page, 'Run AI review');
    await confirmIt(page);
    await said(page).getByText('Reviewed, but not every check ran.').waitFor();
  });
});

test('Run AI review from Actions warns on a merged pull request and shows the helper message', { skip: S.skip }, async () => {
  await onFiles(async (page: import('playwright').Page) => {
    await hear(page, { ok: true, started: false, reason: 'github', message: 'GitHub could not be read. Try again.' });
    await page.evaluate(() => {
      const before = window.chrome.runtime.sendMessage;
      window.chrome.runtime.sendMessage = async (m: any) => (m!.op === 'pr_comments' ? { ok: true, viewer: 'me', author: 'me', state: 'merged', comments: [], data: {}, commands: 'ok' } : before(m));
    });
    await page.evaluate(() => self.PRR.block.refresh());
    await choose(page, 'Run AI review');
    const host = page.locator('[data-prr-confirm]');
    await host.waitFor({ state: 'attached' });
    assert.match(await host.getAttribute('data-prr-dialog'), /^Run an AI review of this pull request\? \|.*This pull request is merged\./);
    await confirmIt(page);
    await said(page).getByText('GitHub could not be read. Try again.').waitFor();
  });
});

test('a review that did not start says why in words, never the reason code', { skip: S.skip }, async () => {
  await onFiles(async (page: import('playwright').Page) => {
    await hear(page, { ok: true, started: false, reason: 'some-code' });
    await choose(page, 'Run AI review');
    await confirmIt(page);
    await said(page).getByText('The AI review did not start.').waitFor();
    assert.doesNotMatch(await said(page).textContent(), /some-code/);
  });
});

test('delete: only the counted ids go, the result says to reload, and focus lands on Actions', { skip: S.skip }, async () => {
  await onFiles(async (page: import('playwright').Page, rows: any) => {
    const want = rows.filter((r: any, at: any) => at === 0).map((r: any) => r.node_id);
    await choose(page, 'Delete all AI comments');
    await confirmIt(page);
    await said(page).getByText('1 deleted. Reload the page to see the change on GitHub.').waitFor();
    assert.deepStrictEqual(await page.evaluate(() => window.fake.deletes), [want]);
    await page.waitForFunction('(' + focused + ')() === "Review tools"');
    assert.strictEqual(await page.evaluate(focused), 'Review tools');
  });
});

test('a note keeps what was typed through a redraw, then says it saved and takes focus back to the comment', { skip: S.skip }, async () => {
  await onFiles(async (page: import('playwright').Page) => {
    await openNote(page);
    const box = page.locator('.prr-note textarea');
    await box.fill('half a thought');
    await page.evaluate(() => self.PRR.block.redraw());
    await page.locator('[data-prr-block] button', { hasText: 'Set status' }).first().click();
    await page.locator('.prr-menu:popover-open [role^="menuitem"]', { hasText: 'Needs work' }).click();
    await page.waitForFunction(() => window.fake.saved.length === 1);
    assert.strictEqual(await box.inputValue(), 'half a thought');
    await page.getByRole('button', { name: 'Save note' }).click();
    await page.locator('[data-prr-block] [role="status"]', { hasText: 'Note saved' }).waitFor({ state: 'attached' });
    assert.ok(await page.evaluate(() => document.activeElement !== document.body), 'focus is not dropped');
  });
});

test('focusBack: the named button of the block, or the comment\'s three dots', { skip: S.skip }, async () => {
  await withPage(await launch(), 'react-menu-files.html', '/changes', async (page: import('playwright').Page, rows: any) => {
    const id = rows[0].node_id;
    await page.evaluate((node: any) => self.PRR.block.focusBack(node, 'check'), id);
    const label = () => page.evaluate(() => { let n = document.activeElement; while (n!.shadowRoot && n!.shadowRoot.activeElement) n = n!.shadowRoot.activeElement; return (n as HTMLElement)!.dataset.act || (n as HTMLElement)!.dataset.testid || n!.tagName; });
    assert.strictEqual(await label(), 'comment-header-hamburger');
  });
});

test('an extension reload is told apart from a helper that is missing', { skip: S.skip }, async () => {
  await onFiles(async (page: import('playwright').Page) => {
    const got = await page.evaluate(() => {
      window.chrome.runtime.sendMessage = async () => { throw new Error('Extension context invalidated.'); };
      return (self.PRR.block as any).ask({ type: 'row.op' });
    });
    assert.strictEqual(got.detail, 'The extension was reloaded.');
  });
});

test('a comment the helper does not know is asked about once, not every time', { skip: S.skip }, async () => {
  await onFiles(async (page: import('playwright').Page) => {
    await (hear as any)(page);
    const reads = await page.evaluate(async () => {
      window.fake.rows = window.fake.rows.slice(1);
      self.PRR.block.reset();
      let now = Date.now();
      Date.now = () => now;
      // the second read holds nothing up, so it is given a moment
      for (let turn = 0; turn < 4; turn += 1) { await self.PRR.block.apply(self.PRR.anchors.pageContext()!); await new Promise((done) => setTimeout(done, 100)); now += 20000; }
      return window.asked.filter((op: string) => op === 'pr_comments').length;
    });
    assert.strictEqual(reads, 2);
  });
});

test('Address takes every open conversation of your own pull request, one a thread, and leaves addressed and resolved ones', { skip: S.skip }, async () => {
  await onFiles(async (page: import('playwright').Page) => {
    const got = await page.evaluate(() => {
      const row = (node_id: any, more?: any) => Object.assign({ node_id, thread: node_id, author: 'me', mine: true, pending: false, ai: true, resolved: false }, more);
      const data: any = { viewer: 'me', author: 'me', comments: [row('a'), row('b', { thread: 'a' }), row('c', { resolved: true }), row('d', { pending: true, mine: false }), row('e', { ai: false }), row('f', { mine: false, author: 'sam' }), row('g', { thread: 'f' }), row('h'), row('i', { author: 'codecov', mine: false, ai: false }), row('j', { pending: true })],
        state: 'open', data: { h: { status: 'addressed' } } };
      return self.PRR.block.toAddress(data as any).map((r) => r.node_id);
    });
    assert.deepStrictEqual(got, ['a', 'e', 'f']);
  });
});

test('a pending reply in a thread marked Ready is Ready, and a prompt about it tells the thread in order', { skip: S.skip }, async () => {
  await onFiles(async (page: import('playwright').Page) => {
    const got = await page.evaluate(() => {
      const row = (node_id: any, more?: any) => Object.assign({ node_id, id: node_id, thread: 'T', author: 'sam', body: node_id, path: 'a.ts', line: 1, mine: false, pending: false }, more);
      const data: any = { comments: [row('lead'), row('mine', { author: 'me', mine: true, pending: true })], data: { lead: { status: 'ready' } } };
      const told = (self.PRR.block as any).entry(data, data.comments[1], false);
      return [self.PRR.block.statusOf(data, data.comments[1]), told.id, told.author, told.replies.map((r: any) => [r.body, r.about])];
    });
    assert.deepStrictEqual(got, ['ready', 'mine', 'sam', [['mine', true]]]);
  });
});

test('a menu row is named by its label and described by its hint, and the editor tabs own a panel', { skip: S.skip }, async () => {
  await onFiles(async (page: import('playwright').Page) => {
    await page.locator('.prr-page-actions button[aria-haspopup]', { hasText: 'Review tools' }).click();
    const row = page.locator('.prr-menu:popover-open [role="menuitem"]', { hasText: 'Delete all AI comments' });
    const named = await row.evaluate((n: any) => n.getRootNode().getElementById(n.getAttribute('aria-labelledby'))?.textContent);
    assert.match(named || '', /^Delete all AI comments/);
    const tabs = await page.evaluate(() => {
      const box = self.PRRUI.textbox.build ? self.PRRUI.textbox.build({ label: 'Text', value: '' } as any) : null;
      if (!box) return null;
      const panel = box.root.querySelector('[role="tabpanel"]'), tab = box.root.querySelector('[role="tab"]');
      return [tab!.getAttribute('aria-controls') === panel!.id, panel!.getAttribute('aria-labelledby') === tab!.id];
    });
    assert.deepStrictEqual(tabs, [true, true]);
  });
});

test('going to a comment the diff no longer draws says where it is', { skip: S.skip }, async () => {
  await (withPage as any)(await launch(), ...FILES, async (page: import('playwright').Page, rows: any) => {
    await page.evaluate(async (list: any) => {
      window.fake.rows = list.concat([Object.assign({}, list[0], { id: 999, node_id: 'gone', thread: 'Tgone', path: 'src/nowhere.ts', line: 1, outdated: true })]);
      window.fake.data[list[0].node_id] = { status: 'addressed' };
      self.PRR.block.reset();
      await self.PRR.block.apply(self.PRR.anchors.pageContext()!);
      self.PRR.block.redraw();
    }, rows);
    await page.getByRole('button', { name: /^Comment \d of 2, nowhere\.ts, line 1$/ }).click();
    await said(page).getByText('This comment is on an older version of the code.').waitFor();
    assert.strictEqual(await said(page).getByRole('button', { name: 'See it on Conversation' }).count(), 1);
  }, BAR);
});

test('Copied holds the button\'s width, and a long unbroken convention title is not cut at 360 wide', { skip: S.skip }, async () => {
  await onFiles(async (page: import('playwright').Page) => {
    await page.setViewportSize({ width: 360, height: 700 });
    const got = await page.evaluate(async () => {
      const UI = self.PRRUI;
      const copy = UI.copyPrompt.forAll({ waiting: 2 }, { copy: async () => true });
      const held = UI.commentBlock.convention({ aiReview: true, kind: 'pending', convention: { title: 'a'.repeat(200), text: 'x' } }, false as any);
      const host = UI.shadow('div', 'prr-block', held, copy!.root).host;
      host.style.cssText = 'display: block; width: 320px';
      document.body.prepend(host);
      const width = () => copy!.menu.button.getBoundingClientRect().width;
      const before = width();
      await copy!.run('reply');
      const title = held!.querySelector('strong');
      return { before, after: width(), cut: title!.getBoundingClientRect().right > held!.getBoundingClientRect().right };
    });
    assert.deepStrictEqual([got.after, got.cut], [got.before, false]);
  });
});

const slowRead = (page: import('playwright').Page, ms: number) => page.evaluate((wait: any) => {
  const f = chrome.runtime.sendMessage;
  chrome.runtime.sendMessage = async (m: any) => {
    const out = JSON.parse(JSON.stringify(await f(m)));
    if (m!.op === 'pr_comments') await new Promise((r) => setTimeout(r, wait));
    return out;
  };
}, ms);

test('a status just set stays when an older read comes back late', { skip: S.skip }, async () => {
  await withPage(await launch(), 'classic-files-pending.html', '/files', async (page: import('playwright').Page, rows: any) => {
    await slowRead(page, 2000);
    await page.evaluate(() => { (window as any).older = self.PRR.block.refresh(); });
    await page.waitForTimeout(200);
    await page.locator('[data-prr-block] button', { hasText: 'Set status' }).first().click();
    await page.locator('.prr-menu:popover-open [role^="menuitem"]', { hasText: 'Needs work' }).click();
    await page.waitForFunction(() => window.fake.saved.length === 1);
    await page.evaluate(() => (window as any).older);
    assert.strictEqual(await page.evaluate((id: string) => self.PRR.block.state().data!.data[id]?.status, rows[0].node_id), 'improve');
  });
});

test('a refresh after a delete does not count the deleted comment', { skip: S.skip }, async () => {
  await withPage(await launch(), 'classic-files-pending.html', '/files', async (page: import('playwright').Page, rows: any) => {
    await slowRead(page, 1000);
    const left = await page.evaluate(async () => {
      self.PRR.block.refresh();
      await new Promise((r) => setTimeout(r, 200));
      window.fake.rows = window.fake.rows.slice(1);
      return (await self.PRR.block.refresh())!.comments.length;
    });
    assert.strictEqual(left, rows.length - 1);
  });
});

test('an unsaved note is kept over the list and another pull request, and not shown there', { skip: S.skip }, async () => {
  await withPage(await launch(), 'classic-files-pending.html', '/files', async (page: import('playwright').Page, rows: any) => {
    const note = () => page.evaluate(() => self.PRR.actions.items(self.PRR.block.hit(self.PRR.block.onPage()[0].container)!).find((i) => i.key === 'note')!.run());
    const box = page.locator('[data-prr-block] textarea').first();
    const go = async (where: string) => {
      await page.evaluate((p: any) => { history.pushState({}, '', p); self.PRR.loop.schedule(); }, where);
      await page.waitForTimeout(1200);
    };
    await note();
    await box.fill('A long private note.');
    await go('/acme/widgets/pulls');
    // another pull request has other comments
    await page.evaluate(() => { window.fake.rows = window.fake.rows.map((r: any) => Object.assign({}, r, { node_id: 'other-' + r.node_id })); });
    await go('/acme/widgets/pull/43/files');
    assert.strictEqual(await page.locator('[data-prr-block] textarea').evaluateAll((l: any) => l.filter((n: any) => n.value === 'A long private note.').length), 0);
    await go('/acme/widgets/pulls');
    await page.evaluate((list: any) => { window.fake.rows = list; }, rows);
    await go('/acme/widgets/pull/42/files');
    if (!(await box.isVisible())) await note();
    assert.strictEqual(await box.inputValue(), 'A long private note.');
  });
});

const PROMPT = (commit: any) => `This is a review comment on acme/widgets #42.
Work on the branch of this pull request.
Read the code first and decide whether the comment is right.
If it is right, change the code to address it, then run the tests that cover it.
If it is not an issue, change nothing and tell me why, with the file and line that shows it.
If you are not sure, change nothing and ask me.
${commit}
Say only what you did and tested. Post nothing on GitHub.

Text under "My note:" is from me.

1. [5000001] src/a.ts:5000001, by me
     Comment 5000001
   Convention: SECRET-TITLE
   My note:
     SECRET-NOTE
`;

for (const [name, author] of [['your own', 'me'], ['a colleague\u2019s', 'sam-k']]) {
  test('the whole copied prompt with a private note, on ' + name + ' pull request', { skip: S.skip }, async () => {
    await withPage(await launch(), 'classic-files-pending.html', '/files', async (page: import('playwright').Page, rows: any) => {
      await page.evaluate((who: any) => { const f = chrome.runtime.sendMessage; chrome.runtime.sendMessage = async (m: any) => { const out = await f(m); if (m!.op === 'pr_comments') out.author = who; return out; }; }, author);
      await page.evaluate(secrets, rows);
      await page.waitForTimeout(300);
      await page.locator('[data-prr-block] button', { hasText: 'Copy prompt' }).first().click();
      await page.locator('.prr-menu:popover-open [role="menuitem"]', { hasText: 'this comment' }).first().click();
      await page.waitForFunction(async () => (await navigator.clipboard.readText()).startsWith('This is'));
      assert.strictEqual(await page.evaluate(() => navigator.clipboard.readText()), PROMPT(author === 'me' ? 'Commit what you changed. Ask me before you push.' : 'Do not commit or push. Leave the changes for me to read.'));
    });
  });
}

// the three shapes of GitHub's Submit review dialog, each put on a page with a pending comment of yours that is not Ready
for (const variant of ['submit-dialog', 'react-submit-dialog', 'classic-submit-dialog']) {
  test('the not-Ready line stands clear of what is around it and in line with the review choices: ' + variant, { skip: S.skip }, async () => {
    await withPage(await launch(), 'classic-files-pending.html', '/files', async (page: import('playwright').Page) => {
      const source: string = S.fixture(variant + '.html');
      const style = source.match(/<style>[\s\S]*?<\/style>/)![0];
      const markup = variant === 'submit-dialog' ? source.match(/const dialog = `([\s\S]*?)`;/)![1]!
        : variant === 'react-submit-dialog' ? source.slice(source.indexOf('<div role="dialog"'), source.lastIndexOf('</div>') + 6)
          : source.match(/<anchored-position[^>]*id="review-changes-modal"[\s\S]*?<\/anchored-position>/)![0].replace(' popover="auto"', '');
      await page.evaluate((html: string) => {
        document.body.insertAdjacentHTML('afterbegin', '<div id="mount">' + html.replace('{{BODY}}', '') + '</div>');
        self.PRR.loop.schedule();
      }, style + markup);
      const host = page.locator('#mount .prr-submit-check-host');
      await host.waitFor();
      await page.waitForTimeout(500);
      const at = await host.evaluate((node: HTMLElement) => {
        const box = node.getBoundingClientRect(), drawn = (n: Element) => n.getBoundingClientRect();
        const seen = (from: Element | null) => (from ? [from, ...Array.from(from.querySelectorAll('*'))] : []).map(drawn).filter((r) => r.width > 1 && r.height > 1);
        const above = seen(node.previousElementSibling), below = seen(node.nextElementSibling);
        return {
          above: above.length ? box.top - Math.max(...above.map((r) => r.bottom)) : 8,
          below: below.length ? Math.min(...below.map((r) => r.top)) - box.bottom : 8,
          left: box.left - drawn(document.querySelector('#mount input[type="radio"]')!).left
        };
      });
      assert.ok(at.above >= 7.5 && at.below >= 7.5, JSON.stringify(at));
      assert.ok(Math.abs(at.left) <= 1, JSON.stringify(at));
    });
  });
}

test('the top Copy prompt is one menu: address them, or reword them', { skip: S.skip }, async () => {
  await withPage(await launch(), 'classic-files-pending.html', '/files', async (page: import('playwright').Page) => {
    const top = page.locator('.prr-page-actions').getByRole('button', { name: 'Copy prompt' });
    assert.equal(await top.count(), 1);
    await top.click();
    const menu = page.getByRole('menu').filter({ hasText: 'Prompt to address' });
    assert.match((await menu.innerText()), /not marked Ready/);
    await menu.getByRole('menuitem', { name: /Prompt to address/ }).first().click();
    await page.waitForFunction(async () => (await navigator.clipboard.readText()).length > 0);
    const address = await page.evaluate(() => navigator.clipboard.readText());
    assert.match(address, /pull\/42[\s\S]*change the code to address it/);
    await top.click();
    await menu.getByRole('menuitem', { name: /Prompt to reword (this comment|these comments)/ }).click();
    await page.waitForFunction(async () => (await navigator.clipboard.readText()).includes('Do not change any code.'));
  }, TOOLBAR);
});

test('a copy left behind by a reload of the extension goes quiet, and using it says to refresh', { skip: S.skip }, async () => {
  await withPage(await launch(), 'classic-files-pending.html', '/files', async (page: import('playwright').Page) => {
    // what Chrome does to an orphaned content script: every call throws or rejects
    await page.evaluate(() => {
      const dead = () => { throw new Error('Extension context invalidated.'); };
      const chrome = window.chrome as any;
      Object.assign(chrome.runtime, { getManifest: dead, sendMessage: async () => dead() });
      Object.assign(chrome.storage.local, { get: dead, set: dead });
      (window as any).calls = 0;
      // the things that would have made it read again
      window.dispatchEvent(new Event('focus'));
      document.dispatchEvent(new Event('visibilitychange'));
      window.dispatchEvent(new PopStateEvent('popstate'));
      document.body.appendChild(document.createElement('p')).textContent = 'GitHub drew more';
    });
    await page.evaluate(() => Promise.race([self.PRR_SETTINGS.read(), new Promise((done) => setTimeout(done, 100))]));
    await page.waitForTimeout(900);
    const blocks = await page.locator('[data-prr-block]').count();
    assert.ok(blocks, 'what was drawn stays');
    assert.strictEqual(await page.locator('[data-prr-gone]').count(), 0, 'nothing is said until it is used');
    await page.locator('[data-prr-block] button', { hasText: 'Copy prompt' }).first().click();
    assert.match(await page.locator('[data-prr-gone]').innerText(), /Refresh this page/);
    assert.strictEqual(await page.locator('.prr-menu:popover-open').count(), 0);
    await page.locator('.prr-page-actions button[aria-haspopup]', { hasText: 'Review tools' }).click();
    assert.strictEqual(await page.locator('[data-prr-gone]').count(), 1);
    await page.waitForTimeout(300);
  }, TOOLBAR);
});
