// The content scripts on GitHub's pages, with a fake chrome object in place of the extension and its helper.
// Headless only. Nothing here reaches GitHub: every request but the fixture itself is refused.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const S = require('./harness.js');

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

function fake(rows) {
  const state = { rows, saved: [], deletes: [], data: {} };
  const answer = (m) => {
    if (m.keys && state.review) return state.review;
    if (m.type !== 'row.op') return { ok: false, state: 'no-review' };
    if (m.op === 'pr_comments') return { ok: true, viewer: 'me', author: 'me', state: 'open', comments: state.rows, data: state.data, commands: 'ok' };
    if (m.op === 'comment_save') { state.saved.push(m.fields); state.data[m.fields.node_id] = { status: m.fields.status, note: m.fields.note }; return Object.assign({ ok: true }, m.fields); }
    if (m.op === 'delete_ai') {
      if (!m.fields.ids) return { ok: true, ids: state.rows.filter((r) => r.pending && r.ai).map((r) => r.node_id), kept: 0 };
      state.deletes.push(m.fields.ids);
      return { ok: true, deleted: m.fields.ids.length, failed: [], kept: 0 };
    }
    return { ok: false, state: 'bad-op' };
  };
  const event = { addListener() {}, removeListener() {} };
  const get = (keys, done) => { const out = keys && !Array.isArray(keys) && typeof keys === 'object' ? keys : {}; if (done) done(out); return Promise.resolve(out); };
  window.fake = state;
  window.chrome = {
    runtime: { id: 'fake', sendMessage: async (m) => answer(m), getManifest: () => ({}), onMessage: event, getURL: (p) => p },
    storage: { local: { get, set: async () => {} }, sync: { get, set: async () => {} }, onChanged: event }
  };
}

const row = (n, extra) => Object.assign({ id: n, node_id: 'N' + n, author: 'sam-k', mine: false, pending: false, body: 'Comment ' + n, ai: false, thread: 'T' + n, resolved: false, path: 'src/a.ts', line: n, old: false }, extra);

async function withPage(browser, fixture, suffix, run, extra = '', from = OPEN) {
  const ctx = await browser.newContext({ permissions: ['clipboard-read', 'clipboard-write'], viewport: { width: 1280, height: 900 } });
  try {
    const url = 'https://github.com/acme/widgets/pull/42' + suffix;
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.route('**/*', (route) => (route.request().url() === url ? route.fulfill({ contentType: 'text/html', body: extra + S.fixture(fixture) }) : route.abort()));
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.evaluate('(' + fake + ')([])');
    // the rows are the page's own comments: the first is your pending AI comment, the rest are someone else's
    for (const file of entry.js) await page.addScriptTag({ content: fs.readFileSync(path.join(from, file), 'utf8') });
    for (const file of entry.css) await page.addStyleTag({ content: fs.readFileSync(path.join(from, file), 'utf8') });
    const found = await page.evaluate(() => self.PRR.block.onPage().map((p) => ({ id: p.id, nodeId: p.nodeId, issue: p.issue })));
    const rows = found.map((p, at) => row(Number(p.id) || at + 1, Object.assign({ node_id: p.nodeId || 'N' + p.id }, at === 0 && !p.issue ? { mine: true, pending: true, ai: true, author: 'me' } : {}, p.issue ? { thread: '', path: '', line: null } : {})));
    await page.evaluate(async (list) => { window.fake.rows = list; self.PRR.block.reset(); self.PRR.loop.schedule(); }, rows);
    await page.waitForTimeout(900);
    await run(page, rows);
    assert.deepStrictEqual(errors, []);
  } finally { await ctx.close(); }
}

let browser;
const launch = async () => browser || (browser = await S.playwright.chromium.launch({ executablePath: S.chromePath, headless: true }));
test.after(async () => { if (browser) await browser.close(); });

for (const [name, fixture, suffix] of PAGES) {
  test(name + ': each comment gets one block, and drawing twice makes no second', { skip: S.skip }, async () => {
    await withPage(await launch(), fixture, suffix, async (page, rows) => {
      assert.ok(rows.length, 'the fixture has comments');
      const count = () => page.evaluate(() => Array.from(document.querySelectorAll('[data-prr-block]'), (n) => n.dataset.prrBlock));
      const first = await count();
      assert.strictEqual(new Set(first).size, first.length);
      assert.strictEqual(first.length, rows.length, 'state ' + await page.evaluate(() => JSON.stringify(document.documentElement.dataset)));
      await page.evaluate(async () => { await self.PRR.block.apply(self.PRR.anchors.pageContext()); });
      assert.deepStrictEqual(await count(), first);
      assert.strictEqual(await page.locator('[data-prr-block][aria-hidden], [aria-hidden="true"] [data-prr-block]').count(), 0);
    });
  });
}

// GitHub's own review button, which Actions stands before
const TOOLBAR = '<div class="diffbar"><div class="diffbar-item"><button type="button" class="js-reviews-toggle">Review changes</button></div></div>';

// the element with the focus, however many shadow roots it is inside
const focused = () => { let at = document.activeElement; while (at.shadowRoot && at.shadowRoot.activeElement) at = at.shadowRoot.activeElement; return at.textContent.trim(); };

test('by keyboard: menus are popovers, the delete dialog is modal, Cancel has focus and focus returns', { skip: S.skip }, async () => {
  await withPage(await launch(), 'classic-files-pending.html', '/files', async (page) => {
    const actions = page.locator('.prr-page-actions button[aria-haspopup]', { hasText: 'Actions' });
    await actions.focus();
    await page.keyboard.press('ArrowDown');
    assert.strictEqual(await page.locator('.prr-menu:popover-open').count(), 1);
    assert.strictEqual(await actions.getAttribute('aria-expanded'), 'true');
    assert.match(await page.evaluate(focused), /Delete all AI comments/);
    await page.keyboard.press('ArrowDown');
    assert.match(await page.evaluate(focused), /Run AI review/);
    // the pointer takes the lit row with it, so one row is highlighted at a time
    const rows = page.locator('.prr-menu:popover-open [role="menuitem"]');
    await rows.first().hover();
    assert.deepStrictEqual(await rows.evaluateAll((l) => l.map((r) => getComputedStyle(r).backgroundColor !== 'rgba(0, 0, 0, 0)')), [true, false]);
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Escape');
    assert.strictEqual(await page.locator('.prr-menu:popover-open').count(), 0);
    assert.strictEqual(await actions.getAttribute('aria-expanded'), 'false');
    assert.strictEqual(await page.evaluate(focused), 'Actions');

    // the dialog is in a closed shadow root: its state shows on the host
    const host = page.locator('[data-prr-confirm]');
    const openDialog = async () => { await page.keyboard.press('Enter'); await page.keyboard.press('Enter'); await host.waitFor({ state: 'attached' }); };
    for (const close of ['Enter', 'Escape']) {
      await openDialog();
      await page.keyboard.press(close);                     // Enter presses Cancel, which has the first focus
      await host.waitFor({ state: 'detached' });
      assert.strictEqual(await page.evaluate(focused), 'Actions');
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
  await withPage(await launch(), 'classic-files-pending.html', '/files', async (page) => {
    await page.locator('[data-prr-block] button', { hasText: 'Set status' }).first().click();
    await page.locator('.prr-menu:popover-open [role="menuitem"]', { hasText: 'Improve' }).click();
    await page.waitForFunction(() => window.fake.saved.length === 1);
    assert.match(await page.locator('.prr-strip p').textContent(), /1 of 1 marked/);
    await page.locator('[data-prr-block] button', { hasText: 'Copy prompt' }).first().click();
    await page.locator('.prr-menu:popover-open [role="menuitem"]', { hasText: 'Check this comment' }).click();
    await page.waitForFunction(async () => (await navigator.clipboard.readText()).startsWith('Check whether'));
    assert.match(await page.evaluate(() => navigator.clipboard.readText()), /^Check whether this review comment on acme\/widgets #42 is right\./);
  });
});

// a saved review and a note for the first comment, which is your pending AI comment
const secrets = async (list) => {
  const mine = Object.assign(list[0], { review: 'k1', finding: 'f1' });
  window.fake.review = { ok: true, review: { key: 'k1' }, findings: [{ id: 'f1', rule_title: 'SECRET-TITLE', convention_text: 'SECRET-CONVENTION' }] };
  window.fake.data[mine.node_id] = { note: 'SECRET-NOTE', status: 'improve' };
  window.fake.rows = list;
  self.PRR.block.reset();
  await self.PRR.block.apply(self.PRR.anchors.pageContext());
  const comment = self.PRR.block.onPage()[0].container;
  self.PRR.actions.items(self.PRR.block.hit(comment)).find((item) => item.key === 'note').run();
};

test('a finding of another review is not read as this comment\u2019s convention', { skip: S.skip }, async () => {
  await withPage(await launch(), 'classic-files-pending.html', '/files', async (page, rows) => {
    await page.evaluate(async (list) => {
      Object.assign(list[0], { review: 'old-deleted', finding: 'f1' });
      window.fake.review = { ok: true, review: { key: 'k1' }, findings: [{ id: 'f1', rule_title: 'Another title', convention_text: 'Another convention' }] };
      window.fake.rows = list;
      self.PRR.block.reset();
      await self.PRR.block.apply(self.PRR.anchors.pageContext());
    }, rows);
    await page.locator('[data-prr-block] button', { hasText: 'Set status' }).first().waitFor();
    assert.strictEqual(await page.locator('.prr-convention').count(), 0);
  });
});

test('as shipped, a script of the page finds no private note and no convention text', { skip: S.skip }, async () => {
  await withPage(await launch(), 'classic-files-pending.html', '/files', async (page, rows) => {
    await page.evaluate(secrets, rows);
    await page.waitForTimeout(300);
    const seen = await page.evaluate(() => {
      const hosts = Array.from(document.querySelectorAll('[data-prr-block], .prr-page-actions, .prr-strip-host'));
      return {
        hosts: hosts.length, roots: hosts.filter((host) => host.shadowRoot).length, inside: hosts.map((host) => host.textContent + host.innerHTML).join(''),
        text: document.body.textContent, html: document.documentElement.outerHTML,
        parts: document.querySelectorAll('.prr-textarea, .prr-convention, .prr-note, .prr-menu, .prr-segment').length,
        values: Array.from(document.querySelectorAll('textarea, input'), (box) => box.value).join('')
      };
    });
    assert.ok(seen.hosts >= 2, 'something is drawn');
    assert.deepStrictEqual([seen.roots, seen.inside, seen.parts], [0, '', 0]);
    for (const secret of ['SECRET-TITLE', 'SECRET-CONVENTION', 'SECRET-NOTE']) assert.ok(![seen.text, seen.html, seen.values].some((s) => s.includes(secret)), secret);
  }, '', S.copyExtension({ asShipped: true }));
});

test('the same page with the roots open does hold them', { skip: S.skip }, async () => {
  await withPage(await launch(), 'classic-files-pending.html', '/files', async (page, rows) => {
    await page.evaluate(secrets, rows);
    assert.match(await page.locator('.prr-convention').first().textContent(), /SECRET-TITLE.*SECRET-CONVENTION/);
    assert.strictEqual(await page.locator('.prr-note textarea').inputValue(), 'SECRET-NOTE');
  });
});

const FILES = ['classic-files-pending.html', '/files'];
const onFiles = async (run) => withPage(await launch(), ...FILES, run, TOOLBAR);
// the fake helper with one more answer: what start_review says, and each thing asked of the worker
const hear = (page, started) => page.evaluate((reply) => {
  const before = window.chrome.runtime.sendMessage;
  window.asked = [];
  window.chrome.runtime.sendMessage = async (m) => { window.asked.push(m.op || m.type); return m.op === 'start_review' ? reply : before(m); };
}, started);
const choose = async (page, name) => {
  await page.locator('.prr-page-actions button[aria-haspopup]', { hasText: 'Actions' }).click();
  await page.locator('.prr-menu:popover-open [role="menuitem"]', { hasText: name }).click();
};
const said = (page) => page.locator('.prr-page-said');
// the dialog is in a closed root: Cancel has the focus, and its action is one Tab away
const confirmIt = async (page) => { await page.locator('[data-prr-confirm]').waitFor({ state: 'attached' }); await page.keyboard.press('Tab'); await page.keyboard.press('Enter'); };
const openNote = (page) => page.evaluate(() => {
  const at = self.PRR.block.onPage()[0];
  self.PRR.actions.items(self.PRR.block.hit(at.container)).find((item) => item.key === 'note').run();
});

test('Run AI review asks first, and Cancel starts nothing', { skip: S.skip }, async () => {
  await onFiles(async (page) => {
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
    assert.match(await said(page).textContent(), /AI review started\..*Conversation tab\. Reload/);
  });
});

test('Run AI review from Actions warns on a merged pull request and shows the helper message', { skip: S.skip }, async () => {
  await onFiles(async (page) => {
    await hear(page, { ok: true, started: false, reason: 'github', message: 'GitHub could not be read. Try again.' });
    await page.evaluate(() => {
      const before = window.chrome.runtime.sendMessage;
      window.chrome.runtime.sendMessage = async (m) => (m.op === 'pr_comments' ? { ok: true, viewer: 'me', author: 'me', state: 'merged', comments: [], data: {}, commands: 'ok' } : before(m));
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
  await onFiles(async (page) => {
    await hear(page, { ok: true, started: false, reason: 'some-code' });
    await choose(page, 'Run AI review');
    await confirmIt(page);
    await said(page).getByText('The AI review did not start.').waitFor();
    assert.doesNotMatch(await said(page).textContent(), /some-code/);
  });
});

test('delete: only the counted ids go, the result says to reload, and focus lands on Actions', { skip: S.skip }, async () => {
  await onFiles(async (page, rows) => {
    const want = rows.filter((r, at) => at === 0).map((r) => r.node_id);
    await choose(page, 'Delete all AI comments');
    await confirmIt(page);
    await said(page).getByText('1 deleted. Reload the page to see it on GitHub.').waitFor();
    assert.deepStrictEqual(await page.evaluate(() => window.fake.deletes), [want]);
    await page.waitForFunction('(' + focused + ')() === "Actions"');
    assert.strictEqual(await page.evaluate(focused), 'Actions');
  });
});

test('a note keeps what was typed through a redraw, then says it saved and takes focus back to the comment', { skip: S.skip }, async () => {
  await onFiles(async (page) => {
    await openNote(page);
    const box = page.locator('.prr-note textarea');
    await box.fill('half a thought');
    await page.evaluate(() => self.PRR.block.redraw());
    await page.locator('[data-prr-block] button', { hasText: 'Set status' }).first().click();
    await page.locator('.prr-menu:popover-open [role="menuitem"]', { hasText: 'Improve' }).click();
    await page.waitForFunction(() => window.fake.saved.length === 1);
    assert.strictEqual(await box.inputValue(), 'half a thought');
    await page.getByRole('button', { name: 'Save note' }).click();
    await page.locator('[data-prr-block] [role="status"]', { hasText: 'Note saved' }).waitFor({ state: 'attached' });
    assert.ok(await page.evaluate(() => document.activeElement !== document.body), 'focus is not dropped');
  });
});

test('focusBack: the named button of the block, or the comment\'s three dots', { skip: S.skip }, async () => {
  await withPage(await launch(), 'react-menu-files.html', '/changes', async (page, rows) => {
    const id = rows[0].node_id;
    await page.evaluate((node) => self.PRR.block.focusBack(node, 'check'), id);
    const label = () => page.evaluate(() => { let n = document.activeElement; while (n.shadowRoot && n.shadowRoot.activeElement) n = n.shadowRoot.activeElement; return n.dataset.act || n.dataset.testid || n.tagName; });
    assert.strictEqual(await label(), 'comment-header-hamburger');
  });
});

test('an extension reload is told apart from a helper that is missing', { skip: S.skip }, async () => {
  await onFiles(async (page) => {
    const got = await page.evaluate(() => {
      window.chrome.runtime.sendMessage = async () => { throw new Error('Extension context invalidated.'); };
      return self.PRR.block.ask({ type: 'row.op' });
    });
    assert.strictEqual(got.detail, 'The extension was reloaded.');
  });
});

test('a comment the helper does not know is asked about once, not every time', { skip: S.skip }, async () => {
  await onFiles(async (page) => {
    await hear(page);
    const reads = await page.evaluate(async () => {
      window.fake.rows = window.fake.rows.slice(1);
      self.PRR.block.reset();
      let now = Date.now();
      Date.now = () => now;
      for (let turn = 0; turn < 3; turn += 1) { await self.PRR.block.apply(self.PRR.anchors.pageContext()); now += 20000; }
      return window.asked.filter((op) => op === 'pr_comments').length;
    });
    assert.strictEqual(reads, 2);
  });
});

test('Address takes the AI review comments of your own pull request, one a thread, and leaves resolved ones', { skip: S.skip }, async () => {
  await onFiles(async (page) => {
    const got = await page.evaluate(() => {
      const row = (node_id, more) => Object.assign({ node_id, thread: node_id, author: 'me', mine: true, pending: false, ai: true, resolved: false }, more);
      const data = { viewer: 'me', author: 'me', comments: [row('a'), row('b', { thread: 'a' }), row('c', { resolved: true }), row('d', { pending: true, mine: false }), row('e', { ai: false })] };
      return self.PRR.block.toAddress(data).map((r) => r.node_id);
    });
    assert.deepStrictEqual(got, ['a']);
  });
});

test('a menu row is named by its label and described by its hint, and the editor tabs own a panel', { skip: S.skip }, async () => {
  await onFiles(async (page) => {
    await page.locator('.prr-page-actions button[aria-haspopup]', { hasText: 'Actions' }).click();
    const row = page.locator('.prr-menu:popover-open [role="menuitem"]').first();
    const named = await row.evaluate((n) => n.getRootNode().getElementById(n.getAttribute('aria-labelledby'))?.textContent);
    assert.match(named || '', /^Delete all AI comments/);
    const tabs = await page.evaluate(() => {
      const box = self.PRRUI.textbox.build ? self.PRRUI.textbox.build({ label: 'Text', value: '' }) : null;
      if (!box) return null;
      const panel = box.root.querySelector('[role="tabpanel"]'), tab = box.root.querySelector('[role="tab"]');
      return [tab.getAttribute('aria-controls') === panel.id, panel.getAttribute('aria-labelledby') === tab.id];
    });
    assert.deepStrictEqual(tabs, [true, true]);
  });
});

test('Next comment on a comment the diff no longer draws says where it is', { skip: S.skip }, async () => {
  await onFiles(async (page, rows) => {
    await page.evaluate(async (list) => {
      window.fake.rows = list.concat([Object.assign({}, list[0], { id: 999, node_id: 'gone', thread: 'Tgone', path: 'src/nowhere.ts', line: 1 })]);
      window.fake.data[list[0].node_id] = { status: 'addressed' };
      self.PRR.block.reset();
      await self.PRR.block.apply(self.PRR.anchors.pageContext());
      self.PRR.block.redraw();
    }, rows);
    await page.getByRole('button', { name: 'Next comment' }).click();
    await said(page).getByText('This comment is on an older version of the code.').waitFor();
    assert.strictEqual(await said(page).getByRole('button', { name: 'See it on Conversation' }).count(), 1);
  });
});

test('Copied holds the button\'s width, and a long unbroken convention title is not cut at 360 wide', { skip: S.skip }, async () => {
  await onFiles(async (page) => {
    await page.setViewportSize({ width: 360, height: 700 });
    const got = await page.evaluate(async () => {
      const UI = self.PRRUI;
      const copy = UI.copyPrompt.forAll({ waiting: 2 }, { copy: async () => true });
      const held = UI.commentBlock.convention({ aiReview: true, kind: 'pending', convention: { title: 'a'.repeat(200), text: 'x' } }, false);
      const host = UI.shadow('div', 'prr-block', held, copy.root).host;
      host.style.cssText = 'display: block; width: 320px';
      document.body.prepend(host);
      const width = () => copy.menu.button.getBoundingClientRect().width;
      const before = width();
      await copy.run('reply');
      const title = held.querySelector('strong');
      return { before, after: width(), cut: title.getBoundingClientRect().right > held.getBoundingClientRect().right };
    });
    assert.deepStrictEqual([got.after, got.cut], [got.before, false]);
  });
});
