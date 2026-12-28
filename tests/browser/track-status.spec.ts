// A status chosen under a thread and the count in the bar, on a made-up Files changed page: your own pull request, someone else's,
// your own review of your own, and no helper. Headless only. Every request but the page itself is refused.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const S = require('./harness.ts');

const OPEN = S.copyExtension();
const entry = JSON.parse(fs.readFileSync(path.join(OPEN, 'manifest.json'), 'utf8')).content_scripts[0];

let browser: any;
test.after(async () => { if (browser) await browser.close(); });

// a comment of the thread T<n>; `me` is the reader
const said = (n: number, author: string, over: any = {}) => ({ id: n, node_id: 'PRRC_' + n, author, mine: author === 'me', pending: false, body: 'Comment ' + n, ai: false, thread: 'T' + n, resolved: false, path: 'src/a.ts', line: n, old: false, outdated: false, ...over });
const pending = (n: number, over: any = {}) => said(n, 'me', { pending: true, ...over });

function page(rows: any[], counter: number | null, buttons: boolean) {
  const names = [...new Set(rows.map((r) => r.thread))];
  const comment = (r: any) => `<div id="r${r.id}" data-marker-navigation-comment-id="${r.node_id}" class="ReviewThreadContainer__a"><div data-testid="comment-header" class="ActivityHeaderContainer__a"><a data-testid="avatar-link">${r.author}</a>
    ${r.pending ? '<span data-testid="pending-badge">Pending</span>' : ''}</div><div class="BodyHTMLContainer__a"><div><div class="markdown-body"><p>${r.body}</p></div></div></div></div>`;
  const thread = (name: string) => {
    const all = rows.filter((r) => r.thread === name), sent = all.some((r) => !r.pending);
    return `<tr class="diffLineRow__a"><td data-diff-cell="text" data-line-number="${all[0].line}"><div data-testid="review-thread" id="${name}">${all.map(comment).join('')}
      ${sent && buttons ? `<div class="row"><button type="button" class="theirs">${all[0].resolved ? 'Unresolve' : 'Resolve'} conversation</button></div>` : ''}</div></td></tr>`;
  };
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="user-login" content="me"><style>body { margin: 0; } section { position: sticky; top: 0; display: flex; gap: 8px; height: 52px; background: #fff; z-index: 9; }</style></head><body>
<section class="stickyHeader__a"><span style="flex:1">A made-up pull request</span><button type="button" class="ReviewMenuButton__a">Submit review${counter === null ? '' : ` <span class="prc-CounterLabel-CounterLabel-a">${counter}</span>`}</button></section>
<div data-testid="progressive-diffs-list"><div id="diff-a" role="region"><div class="diffHeaderWrapper__a"><h3><a href="#diff-a">src/a.ts</a></h3></div><table><tbody>${names.map(thread).join('')}</tbody></table></div></div><div style="height:900px"></div></body></html>`;
}

function fake(init: any) {
  const w = window as any;
  w.fake = { rows: init.rows, kept: init.kept, presses: 0 };
  document.addEventListener('click', (e) => {
    const button = (e.target as Element).closest('.theirs');
    if (!button) return;
    w.fake.presses++;
    const on = button.textContent!.startsWith('Resolve');
    w.fake.rows.forEach((r: any) => { if (r.thread === button.closest('[data-testid]')!.id) r.resolved = on; });
    setTimeout(() => { button.textContent = (on ? 'Unresolve' : 'Resolve') + ' conversation'; }, 50);
  });
  const answer = (m: any) => {
    const heard = w.fake.hear && w.fake.hear(m);
    if (heard) return heard;
    if (m.type !== 'row.op') return { ok: false, state: 'no-review' };
    if (m.op === 'comment_save' && w.fake.refuse) return { ok: false, state: 'storage', detail: 'No room.' };
    if (m.op === 'comment_save') { const { status, seen_id } = m.fields; w.fake.kept[m.fields.node_id] = { status, seen_id }; return { ok: true, status, seen_id }; }
    if (!init.helper) return { ok: false, state: 'host-missing', data: structuredClone(w.fake.kept) };
    if (m.op === 'pr_comments' && w.fake.hangs) return m.fields.cached ? { ok: true, data: structuredClone(w.fake.kept) } : new Promise(() => {});
    if (m.op === 'pr_comments') return structuredClone({ ok: true, viewer: 'me', author: init.author, state: 'open', comments: w.fake.rows, data: w.fake.kept, commands: 'ok' });
    return { ok: false, state: 'bad-op' };
  };
  const event = { addListener() {}, removeListener() {} };
  const get = (keys: any, done: any) => { const out = keys === 'prr.consent' ? { [keys]: { version: 1 } } : keys && !Array.isArray(keys) && typeof keys === 'object' ? { ...keys } : {}; if (done) done(out); return Promise.resolve(out); };
  w.chrome = { runtime: { id: 'x', getURL: (p: any) => p, sendMessage: (m: any, done: any) => { const reply = answer(m); if (done) done(reply); return Promise.resolve(reply); }, onMessage: event, getManifest: () => ({ version: '0' }) },
    storage: { local: { get, set: async () => {} }, sync: { get, set: async () => {} }, onChanged: event } };
}

async function on({ rows, author = 'sam', kept = {}, helper = true, counter = null, buttons = true }: any, run: (at: any) => Promise<void>) {
  browser ??= await S.playwright.chromium.launch({ executablePath: S.chromePath, headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  try {
    const url = 'https://github.com/acme/widgets/pull/42/changes', tab = await ctx.newPage(), errors: string[] = [];
    tab.setDefaultTimeout(8000);
    tab.on('pageerror', (e: any) => errors.push(String(e)));
    await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'https://github.com' });
    const html = page(rows, counter, buttons).replace('A made-up pull request', 'A made-up pull request <span data-testid="issue-pr-title-metadata"><a>' + author + '</a></span>');
    await tab.route('**/*', (route: any) => (route.request().url() === url ? route.fulfill({ contentType: 'text/html', body: html }) : route.abort()));
    await tab.goto(url, { waitUntil: 'domcontentloaded' });
    await tab.evaluate('(' + fake + ')(' + JSON.stringify({ rows, author, kept, helper }) + ')');
    for (const file of entry.css) await tab.addStyleTag({ content: fs.readFileSync(path.join(OPEN, file), 'utf8') });
    for (const file of entry.js) await tab.addScriptTag({ content: fs.readFileSync(path.join(OPEN, file), 'utf8') });
    await tab.waitForFunction(() => { const s = self.PRR.block.state(); return s.data && !s.data.loading; });
    await tab.waitForTimeout(400);
    const bar = tab.locator('.prr-tracker'), status = (thread: string) => tab.locator('#' + thread + ' [data-act="status"]');
    await run({
      tab, bar, status,
      // what the comments half of the bar says, or null when it says nothing
      count: async () => {
        const label = await bar.locator('.prr-track-label').count() && await bar.isVisible() ? await bar.locator('.prr-track-label').textContent() : null;
        const cells = await bar.locator('.prr-track-cell').count(), done = await bar.locator('.prr-track-cell.prr-track-done, .prr-track-cell .prr-track-done').count();
        return label && [label, done, cells];
      },
      states: () => bar.locator('.prr-track-cell').evaluateAll((all: Element[]) => all.map((n) => n.getAttribute('aria-label'))),
      choose: async (thread: string, words: string) => { await status(thread).click(); await tab.getByRole('menuitemradio', { name: words, exact: true }).click(); },
      is: (thread: string, words: string) => tab.waitForFunction(([id, w]: string[]) => Array.from(document.querySelectorAll('#' + id + ' .prr-thread')).some((n) => n.shadowRoot!.querySelector('[data-act="status"]')?.textContent === w), [thread, words]),
      add: (row: any) => tab.evaluate(async (r: any) => { (window as any).fake.rows.push(r); await self.PRR.block.refresh(); }, row),
      presses: () => tab.evaluate(() => (window as any).fake.presses),
      kept: () => tab.evaluate(() => Object.fromEntries(Object.entries((window as any).fake.kept).map(([k, v]: any) => [k, v.status]))),
      prompts: async () => { await tab.locator('.prr-page-actions').getByRole('button', { name: 'Copy prompt' }).click(); return tab.locator('.prr-page-actions .prr-menu:popover-open .prr-menu-label').allInnerTexts(); }
    });
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
}

test('your own pull request: Addressed and Resolved count as done, Open takes it back, and a reply does not count', { skip: S.skip }, async () => {
  const rows = [said(1, 'kim'), said(2, 'kim'), said(3, 'kim'), said(9, 'me', { thread: 'T3', line: 3 })];
  await on({ rows, author: 'me' }, async (at) => {
    assert.deepEqual(await at.count(), ['comments addressed', 0, 3], 'the one you answered is still open');
    await at.choose('T1', 'Addressed');
    await at.is('T1', 'Status: Addressed');
    assert.deepEqual(await at.count(), ['comments addressed', 1, 3]);
    assert.equal(await at.presses(), 0, 'Addressed is private');
    await at.choose('T2', 'Resolved');
    await at.is('T2', 'Status: Resolved');
    await at.tab.waitForTimeout(300);
    assert.deepEqual([await at.count(), await at.presses()], [['comments addressed', 2, 3], 1]);
    await at.choose('T2', 'Open');
    await at.is('T2', 'Status: Open');
    await at.choose('T1', 'Open');
    await at.is('T1', 'Status: Open');
    await at.tab.waitForTimeout(300);
    assert.deepEqual([await at.count(), await at.presses()], [['comments addressed', 0, 3], 2]);
  });
});

test('a new reply on an Addressed conversation is tagged in the bar and under it, and still counts as done', { skip: S.skip }, async () => {
  await on({ rows: [said(1, 'kim'), said(2, 'kim')], author: 'me' }, async (at) => {
    await at.choose('T1', 'Addressed');
    await at.is('T1', 'Status: Addressed');
    await at.add(said(10, 'kim', { thread: 'T1', line: 1 }));
    assert.deepEqual(await at.count(), ['comments addressed', 1, 2]);
    assert.match((await at.states())[0], /addressed, new reply/);
    assert.equal(await at.tab.locator('#T1 .prr-tag-new').count(), 1);
    await at.add(said(11, 'me', { thread: 'T1', line: 1 }));
    assert.doesNotMatch((await at.states())[0], /new reply/, 'answered');
    assert.equal(await at.tab.locator('#T1 .prr-tag-new').count(), 0);
  });
});

test('someone else\u2019s, after you submit: only the conversations you started that need a look', { skip: S.skip }, async () => {
  const rows = [said(1, 'me'), said(2, 'me'), said(3, 'kim')];
  await on({ rows }, async (at) => assert.deepEqual(await at.count(), ['no pending comments', 0, 0], 'nothing has come back yet'));
  await on({ rows: [...rows, said(10, 'sam', { thread: 'T1', line: 1 }), said(11, 'sam', { thread: 'T3', line: 3 })] }, async (at) => {
    assert.deepEqual(await at.count(), ['conversations to look at', 0, 1]);
    await at.choose('T1', 'Addressed');
    await at.is('T1', 'Status: Addressed');
    assert.deepEqual(await at.count(), ['no pending comments', 0, 0], 'it has been looked at');
    await at.add(said(12, 'sam', { thread: 'T1', line: 1 }));
    assert.match((await at.states())[0], /addressed, new reply/);
  });
});

test('your own review of your own: pending first, then the same comments to address, all in one prompt', { skip: S.skip }, async () => {
  await on({ rows: [pending(1), pending(2)], author: 'me', counter: 2 }, async (at) => {
    assert.deepEqual(await at.count(), ['comments ready', 0, 2]);
    await at.choose('T1', 'Ready');
    await at.is('T1', 'Status: Ready');
    assert.deepEqual(await at.count(), ['comments ready', 1, 2]);
    await at.tab.evaluate(async () => { (window as any).fake.rows.forEach((r: any) => { r.pending = false; }); await self.PRR.block.refresh(); });
    assert.deepEqual(await at.count(), ['comments addressed', 0, 2], 'Ready was about submitting it');
    assert.deepEqual(await at.prompts(), ['Prompt to address 2 comments']);
    await at.tab.getByRole('menuitem', { name: 'Prompt to address 2 comments' }).click();
    await at.tab.getByText('Copied').first().waitFor({ state: 'attached' });
    const text = await at.tab.evaluate(() => navigator.clipboard.readText());
    assert.ok(text.includes('Comment 1') && text.includes('Comment 2'));
  });
});

test('two pending comments in one thread share its status, so both can be made ready', { skip: S.skip }, async () => {
  await on({ rows: [pending(1), pending(2, { thread: 'T1', line: 1 })], counter: 2 }, async (at) => {
    await at.choose('T1', 'Ready');
    await at.is('T1', 'Status: Ready');
    assert.deepEqual(await at.kept(), { PRRC_1: 'ready', PRRC_2: 'ready' });
    assert.deepEqual(await at.count(), ['comments ready', 2, 2]);
  });
});

test('a pending reply is not Ready because the comment it answers was', { skip: S.skip }, async () => {
  const rows = [said(1, 'me'), pending(2, { thread: 'T1', line: 1 })];
  await on({ rows, kept: { PRRC_1: { status: 'ready' } }, counter: 1 }, async (at) => {
    await at.is('T1', 'Status: Open');
    assert.deepEqual(await at.count(), ['comments ready', 0, 1]);
    // the conversation's status and the reply's are in one menu, as on your own pull request
    await at.status('T1').click();
    assert.deepEqual(await at.tab.locator('#T1 .prr-menu:popover-open .prr-menu-label').allInnerTexts(), ['Open', 'Addressed', 'Resolved', 'Needs work', 'Ready']);
    assert.equal(await at.tab.getByRole('menuitemradio', { name: 'Ready', exact: true }).getAttribute('aria-checked'), 'false');
    await at.tab.getByRole('menuitemradio', { name: 'Ready', exact: true }).click();
    await at.tab.waitForFunction(() => (window as any).fake.kept.PRRC_2?.status === 'ready' || (window as any).fake.kept.PRRC_2 === 'ready');
    await at.is('T1', 'Status: Open');
    assert.deepEqual(await at.count(), ['comments ready', 1, 1]);
  });
});

test('no helper: pending comments count only when GitHub\u2019s number says all of them are here', { skip: S.skip }, async () => {
  await on({ rows: [pending(1), pending(2)], helper: false, counter: 2 }, async (at) => {
    await at.choose('T2', 'Needs work');
    await at.is('T2', 'Status: Needs work');
    assert.deepEqual(await at.count(), ['comments ready', 0, 2]);
    assert.match((await at.states())[1], /needs work/);
  });
  for (const counter of [5, null]) await on({ rows: [pending(1), pending(2)], helper: false, counter }, async (at) => {
    assert.equal(await at.count(), null, 'GitHub says ' + counter);
    assert.equal(await at.bar.isVisible(), false, 'no arrows either');
    assert.equal(await at.status('T1').innerText(), 'Set status', 'statuses still work');
  });
});

test('no helper, your own pull request: no count, no number in the prompt, and Resolved only where GitHub\u2019s button is', { skip: S.skip }, async () => {
  const rows = [said(1, 'kim'), said(2, 'kim', { resolved: true })];
  await on({ rows, author: 'me', helper: false }, async (at) => {
    assert.equal(await at.count(), null);
    assert.deepEqual([await at.status('T1').innerText(), await at.status('T2').innerText()], ['Status: Open', 'Status: Resolved']);
    assert.deepEqual(await at.prompts(), ['Prompt to address the comments on this page', 'Prompt to draft replies to the comments on this page']);
    await at.tab.keyboard.press('Escape');
    await at.choose('T1', 'Resolved');
    await at.is('T1', 'Status: Resolved');
    assert.equal(await at.presses(), 1);
  });
  await on({ rows, author: 'me', helper: false, buttons: false }, async (at) => {
    assert.equal(await at.tab.locator('[data-act="status"]').count(), 2);
    await at.status('T1').click();
    assert.equal(await at.tab.getByRole('menuitemradio', { name: 'Resolved', exact: true }).getAttribute('aria-disabled'), 'true');
  });
});

test('someone else\u2019s: Review tools can track every conversation, and the bar keeps to it', { skip: S.skip }, async () => {
  await on({ rows: [pending(1), said(2, 'kim'), said(3, 'sam')], counter: 1 }, async (at) => {
    assert.deepStrictEqual(await at.count(), ['comments ready', 0, 1]);
    const tools = at.tab.locator('.prr-page-actions').getByRole('button', { name: 'Review tools' });
    await tools.click();
    assert.strictEqual(await at.tab.getByRole('menuitemradio', { name: /Your pending comments/ }).getAttribute('aria-checked'), 'true');
    await at.tab.getByRole('menuitemradio', { name: /All conversations/ }).click();
    await at.tab.locator('.prr-tracker').getByText('conversations addressed').waitFor();
    assert.deepStrictEqual(await at.count(), ['conversations addressed', 0, 2]);
    await at.add(said(4, 'kim'));
    assert.deepStrictEqual(await at.count(), ['conversations addressed', 0, 3]);
    await tools.click();
    assert.strictEqual(await at.tab.getByRole('menuitemradio', { name: /All conversations/ }).getAttribute('aria-checked'), 'true');
  });
});

test('your own with every comment addressed opens on files, and one with a comment left does not swap as you address it', { skip: S.skip }, async () => {
  const mode = (at: any) => at.tab.evaluate(() => document.querySelector('.prr-tracker-host')!.shadowRoot!.querySelector('.prr-track-label')!.textContent);
  const files = (at: any) => at.tab.evaluate(async () => {
    self.PRR.trackFiles.side = () => ({ items: [{ path: 'src/a.ts', state: 'unviewed' }], at: -1 });
    await self.PRR.block.refresh();
  });
  await on({ rows: [said(1, 'kim')], author: 'me', kept: { PRRC_1: { status: 'addressed' } } }, async (at) => { await files(at); assert.strictEqual(await mode(at), 'files viewed'); });
  await on({ rows: [said(1, 'kim')], author: 'me' }, async (at) => {
    await files(at);
    assert.strictEqual(await mode(at), 'comments addressed');
    await at.choose('T1', 'Addressed');
    await at.is('T1', 'Status: Addressed');
    assert.strictEqual(await mode(at), 'comments addressed');
  });
});

test('without the helper a status stays with its conversation when another is added above it', { skip: S.skip }, async () => {
  await on({ rows: [said(1, 'kim'), said(2, 'kim')], author: 'me', helper: false }, async (at) => {
    await at.tab.evaluate(() => {
      const row = document.getElementById('T1')!.closest('tr')!, added = row.cloneNode(true) as HTMLElement;
      added.querySelectorAll('[data-prr-block], [data-prr-label]').forEach((n) => n.remove());
      added.innerHTML = added.innerHTML.replace(/PRRC_1/g, 'PRRC_7').replace('id="T1"', 'id="T7"').replace('id="r1"', 'id="r7"');
      row.before(added);
    });
    await at.tab.locator('#T7 [data-act="status"]').waitFor();
    await at.choose('T2', 'Addressed');
    await at.is('T2', 'Status: Addressed');
    assert.deepEqual(await at.kept(), { PRRC_2: 'addressed' });
    await at.is('T1', 'Status: Open');
  });
});

test('Addressed chosen again after a reply counts the reply as seen', { skip: S.skip }, async () => {
  await on({ rows: [said(1, 'kim'), said(2, 'kim')], author: 'me' }, async (at) => {
    await at.choose('T1', 'Addressed');
    await at.is('T1', 'Status: Addressed');
    await at.tab.evaluate(() => { const c = document.getElementById('r1')!, added = c.cloneNode(true) as HTMLElement; added.id = 'r10'; added.dataset.markerNavigationCommentId = 'PRRC_10'; added.querySelectorAll('[data-prr-block]').forEach((n) => n.remove()); c.after(added); });
    await at.add(said(10, 'kim', { thread: 'T1', line: 1 }));
    await at.tab.locator('#T1 .prr-tag-new').waitFor();
    await at.choose('T1', 'Addressed');
    await at.tab.waitForFunction(() => !Array.from(document.querySelectorAll('#T1 .prr-thread')).some((n) => n.shadowRoot!.querySelector('.prr-tag-new')));
    await at.is('T1', 'Status: Addressed');
  });
});

test('a status that could not be saved after unresolving still says so', { skip: S.skip }, async () => {
  await on({ rows: [said(1, 'kim', { resolved: false }), said(2, 'kim')], author: 'me' }, async (at) => {
    await at.choose('T1', 'Resolved');
    await at.is('T1', 'Status: Resolved');
    await at.tab.evaluate(() => { (window as any).fake.refuse = true; });
    await at.choose('T1', 'Addressed');
    await at.is('T1', 'Status: Open');
    await at.tab.waitForTimeout(500);
    assert.equal(await at.tab.locator('#T1 .prr-thread').getByText('Status not saved.').count(), 1);
    await at.tab.evaluate(() => { (window as any).fake.refuse = false; });
    await at.choose('T1', 'Addressed');
    await at.is('T1', 'Status: Addressed');
    assert.equal(await at.tab.getByText('Status not saved.').count(), 0);
  });
});

test('Next after your comment has gone from the list goes on from its place', { skip: S.skip }, async () => {
  await on({ rows: [1, 2, 3, 4, 5].map((n) => said(n, 'kim')), author: 'me', kept: { PRRC_1: { status: 'addressed' }, PRRC_4: { status: 'addressed' } } }, async (at) => {
    const here = () => at.bar.locator('.prr-track-cell[aria-current]').getAttribute('aria-label');
    const press = async (name: RegExp) => { await at.bar.getByRole('button', { name }).click(); await at.tab.waitForTimeout(400); };
    await press(/^Next/);
    await press(/^Next/);
    assert.match(await here(), /line 3/);
    await at.tab.evaluate(async () => { const f = (window as any).fake; f.rows = f.rows.filter((r: any) => r.id !== 3); await self.PRR.block.refresh(); });
    await press(/^Next/);
    assert.match(await here(), /line 5/, 'past the addressed one');
  });
});

test('your own pull request: Copy prompt stays where you spoke last, and goes once it is resolved', { skip: S.skip }, async () => {
  await on({ rows: [said(1, 'kim'), said(9, 'me', { thread: 'T1', line: 1 }), said(2, 'me')], author: 'me' }, async (at) => {
    const copy = (thread: string) => at.tab.locator('#' + thread + ' .prr-thread').getByRole('button', { name: /^Copy prompt/ });
    assert.deepEqual([await copy('T1').count(), await copy('T2').count()], [1, 1]);
    await at.choose('T2', 'Resolved');
    await at.is('T2', 'Status: Resolved');
    assert.equal(await copy('T2').count(), 0);
  });
});

test('a review of your own: each comment is in one prompt only', { skip: S.skip }, async () => {
  await on({ rows: [pending(1, { ai: true }), pending(2, { ai: true }), pending(3)], author: 'me' }, async (at) => {
    assert.deepEqual(await at.prompts(), ['Prompt to address these comments', 'Prompt to reword these comments']);
  });
});

test('Review tools is there with nothing in it but the preferences', { skip: S.skip }, async () => {
  await on({ rows: [said(1, 'kim')], author: 'sam', helper: false }, async (at) => {
    await at.tab.locator('.prr-page-actions').getByRole('button', { name: 'Review tools' }).click();
    assert.match((await at.tab.locator('.prr-page-actions .prr-menu:popover-open .prr-menu-label').allInnerTexts()).join('|'), /Preferences/);
  });
});

test('a status chosen before the comments are read is shown at once', { skip: S.skip }, async () => {
  await on({ rows: [said(1, 'kim'), said(2, 'kim')], author: 'me' }, async (at) => {
    await at.tab.evaluate(() => { (window as any).fake.hangs = true; self.PRR.block.reset(); self.PRR.loop.schedule(); });
    await at.tab.waitForFunction(() => self.PRR.block.state().data?.loading);
    await at.is('T1', 'Status: Open');
    await at.choose('T1', 'Addressed');
    await at.is('T1', 'Status: Addressed');
  });
});

test('Review tools opened while the page loads fills in, still open', { skip: S.skip }, async () => {
  await on({ rows: [said(1, 'kim')], author: 'sam', helper: true }, async (at) => {
    const items = async () => (await at.tab.locator('.prr-page-actions .prr-menu:popover-open .prr-menu-label').allInnerTexts()).join('|');
    await at.tab.evaluate(() => {
      const w = window as any, send = chrome.runtime.sendMessage as any;
      w.held = [];
      (chrome.runtime as any).sendMessage = (m: any, done: any) => (m.op === 'pr_comments' && !m.fields.cached && w.held ? new Promise((go) => { w.held.push(() => send(m, done).then(go)); }) : send(m, done));
      self.PRR.block.reset();
      self.PRR.loop.schedule();
    });
    await at.tab.waitForFunction(() => self.PRR.block.state().data?.loading);
    await at.tab.locator('.prr-page-actions').getByRole('button', { name: 'Review tools' }).click();
    const early = await items();
    await at.tab.evaluate(() => { const w = window as any; const all = w.held; w.held = null; all.forEach((go: any) => go()); });
    await at.tab.waitForFunction(() => !self.PRR.block.state().data?.loading);
    await at.tab.waitForTimeout(200);
    assert.notEqual(await items(), early);
    assert.match(await items(), /Preferences/);
  });
});

test('a slow answer from GitHub does not hold up a redraw of comments read a while ago', { skip: S.skip }, async () => {
  await on({ rows: [said(1, 'kim'), said(2, 'kim')], author: 'me' }, async (at) => {
    await at.tab.evaluate(() => {
      const now = Date.now;
      Date.now = () => now() + 61000;
      (window as any).fake.hangs = true;
      document.querySelectorAll('.prr-thread').forEach((n) => n.remove());
      document.querySelector('table')!.append(document.createElement('tbody'));
    });
    await at.tab.waitForFunction(() => document.querySelectorAll('.prr-thread').length === 2);
  });
});

// another pull request opened in the same tab, as GitHub does it
const move = (tab: any, path: string) => tab.evaluate((to: string) => { history.pushState({}, '', to); document.dispatchEvent(new Event('soft-nav:react-done')); }, path);

test('a review read late is not shown on the pull request opened since', { skip: S.skip }, async () => {
  await on({ rows: [pending(1)] }, async (at) => {
    await at.tab.evaluate(() => {
      const w = window as any;
      w.fake.hear = (m: any) => (m.type === self.PRR.contract.message.LOAD ? (String(m.pr) === '42' ? new Promise((done) => setTimeout(() => { w.late = true; done({ ok: true, findings: [], current: true }); }, 1500)) : { ok: false, state: 'no-review' }) : null);
      self.PRR.block.reset(); self.PRR.loop.schedule();
    });
    await at.tab.waitForTimeout(500);
    await move(at.tab, '/acme/widgets/pull/43/changes');
    await at.tab.waitForFunction(() => (window as any).late);
    await at.tab.waitForTimeout(500);
    assert.deepEqual(await at.tab.evaluate(() => [String(self.PRR.block.ctx()!.pr), self.PRR.block.state().reviewed]), ['43', false]);
  });
});

test('a slow read for a comment it does not know holds nothing up', { skip: S.skip }, async () => {
  await on({ rows: [said(1, 'kim'), said(2, 'kim')], author: 'me' }, async (at) => {
    await at.tab.evaluate(() => {
      const w = window as any, real = Date.now;
      w.fake.rows = w.fake.rows.slice(0, 1);
      return self.PRR.block.refresh().then(() => {
        Date.now = () => real() + 20000;
        w.slow = 0;
        w.fake.hear = (m: any) => (m.op === 'pr_comments' && String(m.pr ?? m.fields?.pr) === '42' ? (w.slow++, new Promise(() => {})) : null);
        document.querySelector('[data-testid="progressive-diffs-list"]')!.append(document.createElement('i'));
      });
    });
    await at.tab.waitForFunction(() => (window as any).slow > 0);
    await move(at.tab, '/acme/widgets/pull/43/changes');
    await at.tab.waitForFunction(() => String(self.PRR.block.ctx()?.pr) === '43', null, { timeout: 3000 });
  });
});

test('your pending reply on your own pull request keeps the conversation\u2019s status, and has its own', { skip: S.skip }, async () => {
  await on({ rows: [said(1, 'kim'), pending(2, { thread: 'T1', line: 1 }), said(3, 'kim')], author: 'me', kept: { PRRC_1: { status: 'addressed' } }, counter: 1 }, async (at) => {
    await at.is('T1', 'Status: Addressed');
    await at.status('T1').click();
    assert.deepEqual(await at.tab.locator('#T1 .prr-menu:popover-open .prr-menu-label').allInnerTexts(), ['Open', 'Addressed', 'Resolved', 'Needs work', 'Ready']);
    await at.tab.getByRole('menuitemradio', { name: 'Ready', exact: true }).click();
    await at.tab.waitForFunction(() => (window as any).fake.kept.PRRC_2);
    assert.deepEqual(await at.kept(), { PRRC_1: 'addressed', PRRC_2: 'ready' });
    await at.is('T1', 'Status: Addressed');
    await at.choose('T1', 'Open');
    await at.is('T1', 'Status: Open');
    assert.equal((await at.kept()).PRRC_2, 'ready');
  });
});

test('a conversation with your pending reply in it needs no draft, and is still to address', { skip: S.skip }, async () => {
  await on({ rows: [said(1, 'kim'), pending(2, { thread: 'T1', line: 1 }), said(3, 'kim')], author: 'me', counter: 1 }, async (at) => {
    assert.deepEqual(await at.tab.evaluate(() => self.PRR.block.toDraft(self.PRR.block.state().data!).map((r: any) => r.id)), [3]);
    assert.ok((await at.prompts()).includes('Prompt to address 2 comments'));
  });
});

test('Next goes on from its place when comments before it leave the list too', { skip: S.skip }, async () => {
  const here = (at: any) => at.bar.locator('.prr-track-cell[aria-current]').getAttribute('aria-label');
  const next = async (at: any) => { await at.bar.getByRole('button', { name: /^Next/ }).click(); await at.tab.waitForTimeout(400); };
  await on({ rows: [1, 2, 3, 4, 5].map((n) => pending(n)), counter: 5 }, async (at) => {
    for (let n = 0; n < 3; n++) await next(at);
    assert.match(await here(at), /line 3/);
    for (const id of [1, 3]) await at.tab.evaluate(async (gone: number) => { const f = (window as any).fake; f.rows = f.rows.filter((r: any) => r.id !== gone); document.getElementById('T' + gone)!.closest('tr')!.remove(); await self.PRR.block.refresh(); }, id);
    await next(at);
    assert.match(await here(at), /line 4/);
  });
  const looks = [1, 2, 3, 4].flatMap((n) => [said(n, 'me'), said(n + 10, 'sam', { thread: 'T' + n, line: n })]);
  await on({ rows: looks }, async (at) => {
    for (let n = 0; n < 3; n++) await next(at);
    assert.match(await here(at), /line 3/);
    for (const thread of ['T1', 'T3']) { await at.choose(thread, 'Addressed'); await at.is(thread, 'Status: Addressed'); }
    await next(at);
    assert.match(await here(at), /line 4/);
    assert.equal(await at.tab.getByText(/^Back to the first/).count(), 0);
    await next(at);
    assert.equal(await at.tab.getByText('Back to the first conversation.').count() > 0, true);
  });
});

test('what you track lasts over the Checks tab, and not over another pull request', { skip: S.skip }, async () => {
  await on({ rows: [pending(1), said(2, 'kim'), said(3, 'sam')], counter: 1 }, async (at) => {
    await at.tab.locator('.prr-page-actions').getByRole('button', { name: 'Review tools' }).click();
    await at.tab.getByRole('menuitemradio', { name: /All conversations/ }).click();
    await at.bar.getByText('conversations addressed').waitFor();
    await move(at.tab, '/acme/widgets/pull/42/checks');
    await at.tab.waitForTimeout(500);
    await move(at.tab, '/acme/widgets/pull/42/changes');
    await at.bar.getByText('conversations addressed').waitFor();
    await move(at.tab, '/acme/widgets/pull/43/changes');
    await at.bar.getByText('comments ready').waitFor();
  });
});

test('only a general comment to address: the prompt says so', { skip: S.skip }, async () => {
  await on({ rows: [said(1, 'kim', { thread: null, path: null, line: null, issue: true })], author: 'me' }, async (at) => {
    if (!(await at.prompts()).some((words: string) => /^Prompt to address/.test(words))) return assert.fail('no prompt');
    await at.tab.getByText(/This is a general comment\./).first().waitFor();
  });
});

test('an AI review is not asked about while the tab is hidden, and is once it is back', { skip: S.skip }, async () => {
  await on({ rows: [said(1, 'kim')], author: 'me' }, async (at) => {
    await at.tab.evaluate(() => {
      const w = window as any;
      w.asked = 0;
      w.fake.hear = (m: any) => (m.op === 'review_status' ? (w.asked++, { ok: true, running: { started_at: '2026-02-02T10:00:00Z' } }) : null);
      (self.PRR.config as any).rowPollMs = 150;
      w.hidden = false;
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => w.hidden });
      self.PRR.block.reset(); self.PRR.pageActions.remove(); self.PRR.loop.schedule();
    });
    const asked = () => at.tab.evaluate(() => (window as any).asked);
    await at.tab.waitForFunction(() => (window as any).asked > 2);
    await at.tab.evaluate(() => { (window as any).hidden = true; });
    await at.tab.waitForTimeout(400);
    const before = await asked();
    await at.tab.waitForTimeout(800);
    assert.equal(await asked(), before);
    await at.tab.evaluate(() => { (window as any).hidden = false; document.dispatchEvent(new Event('visibilitychange')); });
    await at.tab.waitForFunction((n: number) => (window as any).asked > n, before);
  });
});
