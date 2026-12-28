// The content scripts on GitHub's pages, with a fake chrome object in place of the extension and its helper.
// Headless only. Nothing here reaches GitHub: every request but the fixture itself is refused.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const S = require('./harness.ts');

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

const slowRead = (page: import('playwright').Page, ms: number) => page.evaluate((wait: any) => {
  const f = chrome.runtime.sendMessage;
  chrome.runtime.sendMessage = async (m: any) => {
    const out = JSON.parse(JSON.stringify(await f(m)));
    if (m!.op === 'pr_comments') await new Promise((r) => setTimeout(r, wait));
    return out;
  };
}, ms);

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
