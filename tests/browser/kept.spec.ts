// What a person typed or marked stays, through tab changes, failed reads and a second tab. The whole extension runs,
// with a stand-in helper in the service worker that keeps what it is told.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const H = require('./harness.ts');

const BASE = 'https://github.com/acme/widgets/pull/';

function comment(r: any) {
  return `<div id="discussion_r${r.id}" class="timeline-comment-group js-comment review-comment ${r.pending ? 'js-pending-review-comment' : ''}">
  <div class="clearfix"><h3 class="timeline-comment-header"><strong><a class="author" href="#">${r.author}</a></strong> ${r.pending ? '<span title="Label: Pending" class="Label">Pending</span>' : ''}</h3>
  <div class="timeline-comment-actions"><details class="details-overlay"><summary class="timeline-comment-action" aria-haspopup="menu" role="button"><svg class="octicon octicon-kebab-horizontal" width="16" height="16"></svg></summary>
  <details-menu class="dropdown-menu" role="menu" src="/x"><button type="button" class="dropdown-item" role="menuitem">Quote reply</button></details-menu></details></div></div>
  <div class="edit-comment-hide"><div class="comment-body markdown-body js-comment-body"><p>${r.body}</p></div></div>
  <form class="js-comment-update"><textarea aria-label="Edit">${r.body}</textarea></form></div>`;
}
// `replies` are the later comments of a thread; `resolve` draws GitHub's Resolve conversation row under it
const threads = (rows: any) => rows.filter((r: any) => !r.reply).map((r: any) => `<div class="js-comment-container js-resolvable-timeline-thread-container"><a class="text-mono" href="#">${r.path}</a><table class="diff-table"><tr><td class="blob-num" data-line-number="${r.line}"></td><td class="blob-code">code</td></tr></table><div class="js-inline-comments-container"><div class="js-line-comments"><div class="js-comments-holder">${comment(r)}${(r.replies || []).map(comment).join('')}</div><div class="inline-comment-form-container"><button>Reply</button></div></div></div>${r.resolve ? '<div class="resolve-row" style="display:flex;padding:8px 16px"><form onsubmit="return false"><button>Resolve conversation</button></form></div>' : ''}</div>`).join('');

const [SHELL, INNER] = H.fixture('classic-conversation.html').split('<div id="repo-content-pjax-container">');
function body(tab: any, rows: any) {
  if (tab === 'checks') return '<div class="js-check-suites-sidebar">Checks</div>';
  const inner = INNER.split('</body>')[0].replace(/<\/div>\s*$/, '');
  return inner.replace('SECRET-DESC-TEXT</p></div>\n    </div>', 'SECRET-DESC-TEXT</p></div>\n    </div>' + threads(rows));
}

const row = (n: number, more?: any) => Object.assign({ id: 9000 + n, node_id: 'N' + (9000 + n), author: 'secretperson', mine: true, pending: true, body: 'Comment number ' + n, ai: true, review: 'k', finding: 'f' + n, thread: 'T' + n, resolved: false, path: 'src/a.ts', line: n * 3, old: false }, more);
const theirs = (n: number) => row(n, { author: 'sam', mine: false, pending: false, ai: false });

// runs in the service worker
function install(init: any) {
  const s = (self as any).F = Object.assign({ rows: [], jobs: {}, status: {}, delay: {}, since: null, made: 0, jobState: 'running', stops: true, kept: 0 }, init);
  (self as any).CALLS = [];
  const c = (v: any) => JSON.parse(JSON.stringify(v));
  const ops = {
    hello: () => ({ commands: 'ok' }),
    pr_comments: () => ({ viewer: 'secretperson', author: 'someone', state: 'open', comments: c(s.rows), data: {}, commands: 'ok' }),
    comment_update: (m: any) => { s.rows.find((x: any) => x.node_id === m.node_id).body = m.text; return { updated: true, node_id: m.node_id, body: m.text }; },
    ai_start: (m: any) => { const job = 'job' + (++s.made); s.jobs[job] = { job, job_state: s.jobState, about: m.about ?? '', supplied: [] }; return { started: true, job, job_state: s.jobState }; },
    ai_result: (m: any) => {
      if (m.job) return c(s.jobs[m.job]);
      return m.kind ? { job: null } : { answer_command: 'ok' };
    },
    ai_cancel: () => ({ cancelled: true }),
    delete_ai: () => ({ ids: s.rows.map((r: any) => r.node_id), kept: s.kept }),
    reply_facts: (m: any) => ({ facts: Object.fromEntries(m.comment_ids.map((id: string) => [String(id), { id, path: 'src/a.ts', line: 12, thread: [{ author: 'sam', body: 'x' }], commits: [{ touches: true }] }])) }),
    since_check: () => Object.assign({ head: 'c'.repeat(40), review: null, force_pushed: false, new_commits: 0, since_command: true, comments: {} }, s.since),
    review_status: () => Object.assign({ running: null, last: null, review: null, comments: null, unreadable: [], commands: 'ok', limits: { running: 0, max: 3 } }, c(s.status)),
    github_info: () => ({ login: 'secretperson', state: 'OPEN', author: 'someone', head: 'a'.repeat(40), own: false, unavailable: '' }),
    list_reviews: () => ({ reviews: [], pick: '', pick_matches_head: false, unreadable: [] }),
    pending_comments: () => ({ key: 'k', comments: [], total: 0 }),
    pr_checks: () => ({}),
    start_review: () => { s.status.running = { stage: 'Reading the diff', stage_key: '', done: null, of: null, started_at: '2026-12-20T10:00:00Z', elapsed_seconds: 0, quiet_seconds: 0, can_stop: true }; return { started: true }; },
    cancel_review: () => (s.stops ? { cancelled: true } : { cancelled: false, reason: 'not-running' })
  };
  self.PRR_PROVIDER.handle = async (m) => {
    const type = m.type.slice(3);
    if (type === 'hello') return { ok: true, ai: { state: 'ready', jobs: ['improve', 'ask', 'reply', 'check'] } };
    (self as any).CALLS.push({ op: m.type, f: m });
    if (['improve', 'ask', 'reply', 'check'].includes(type)) { const job = 'job' + (++s.made); s.jobs[job] = { ok: true, job, state: s.jobState, input: m.input }; return { ok: true, job, state: s.jobState }; }
    if (type === 'job') return s.jobs[m.job] ? c(s.jobs[m.job]) : { ok: false, state: 'lost' };
    return { ok: true };
  };
  (chrome.runtime as any).sendNativeMessage = (_n: any, m: any, cb: any) => {
    (self as any).CALLS.push({ op: m.op, f: m });
    const out = (ops as any)[m.op] ? Object.assign({ v: 2, ok: true }, (ops as any)[m.op](m)) : { v: 2, ok: false, state: 'bad-op', detail: m.op };
    setTimeout(() => cb(out), s.delay[m.op] ?? 20);
  };
}

async function until(check: any, what: any) {
  const end = Date.now() + 20000;
  while (!(await check())) {
    if (Date.now() > end) assert.fail('never happened: ' + what);
    await new Promise((r) => setTimeout(r, 50));
  }
}

async function start(t: import('node:test').TestContext, init: any) {
  const ctx = await H.launch('light');
  t.after(() => ctx.close());
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'https://github.com' });
  const sw = ctx.serviceWorkers()[0];
  await sw.evaluate(install, init);
  // what you keep is in the browser's storage: statuses and drafts are put there first, and read from there
  const KEY = 'prr.comments.acme/widgets#42';
  const kept: any = {};
  Object.entries(init.data ?? {}).forEach(([node, entry]) => { kept[node] = Object.assign({}, entry); });
  Object.entries(init.drafts ?? {}).forEach(([node, draft]) => { kept[node] = Object.assign({}, kept[node], { draft }); });
  if (Object.keys(kept).length) await sw.evaluate(([key, comments]: any) => chrome.storage.local.set({ [key]: { schema: 1, comments } }), [KEY, kept]);
  return {
    F: (fn: any, arg?: any) => sw.evaluate(fn, arg),
    saved: (node: any) => sw.evaluate(async ([key, id]: any) => ({ ...((await chrome.storage.local.get(key))[key] as any)?.comments[id as string] }), [KEY, node]),
    calls: (op: string) => sw.evaluate((o: any) => (self as any).CALLS.filter((c: any) => c.op === o).map((c: any) => c.f), op),
    async open() {
      const page = await ctx.newPage();
      const errors: any[] = [];
      page.on('pageerror', (e: any) => errors.push(String(e)));
      t.after(() => assert.deepStrictEqual(errors, []));
      await page.route('**/*', (route: import('playwright').Route) => (route.request().resourceType() === 'document'
        ? route.fulfill({ contentType: 'text/html', body: SHELL + '<div id="repo-content-pjax-container">' + body('conv', init.rows) + '</div></body></html>' }) : route.abort()));
      await page.goto(BASE + '42', { waitUntil: 'domcontentloaded' });
      page.block = (n: number) => page.locator(`[data-prr-block="N${9000 + n}"]`);
      page.menu = async (n: number, words: string) => {
        await page.evaluate((id: string) => { (document.querySelector('#discussion_r' + id + ' details') as HTMLDetailsElement)!.open = true; }, 9000 + n);
        await page.locator(`#discussion_r${9000 + n} .prr-menu-item`, { hasText: words }).click();
      };
      // GitHub's own tab change: the address and the body change, the document stays
      page.soft = async (path: string, tab = 'conv') => {
        await page.evaluate(([to, inner]: any) => { history.pushState({}, '', to); document.querySelector('#repo-content-pjax-container')!.innerHTML = inner; document.dispatchEvent(new Event('turbo:load')); }, ['/acme/widgets/pull/' + path, body(tab, init.rows)]);
        if (tab === 'checks') await page.waitForFunction(() => document.documentElement.dataset.prrState === 'idle');
        else await page.locator('[data-prr-block]').first().waitFor({ state: 'attached' });
      };
      page.touch = () => page.evaluate(() => document.body.append(document.createElement('i')));
      await page.locator('.prr-page-actions').waitFor();
      return page;
    }
  };
}

const press = (scope: any, words: any) => scope.locator('button', { hasText: words }).first().click();
const setStatus = async (page: import('playwright').Page, n: number, words: string) => {
  await press((page as any).block(n), /Set status|Status:/);
  await (page as any).block(n).locator('[role^=menuitem]', { hasText: words }).last().click();
};
// a block is a shadow host, so its own innerText is empty
const text = async (locator: any) => (await locator.evaluateAll((all: any) => {
  const deep = (el: any): any => [el.shadowRoot, ...el.childNodes].filter(Boolean).map((n) => {
    if (n.nodeType === 3) return n.data;
    return n.nodeName === 'STYLE' ? '' : deep(n);
  }).join('');
  return all.map(deep);
})).join(' ').replace(/\s+/g, ' ');
const shows = (locator: any, pattern: any) => until(async () => pattern.test(await text(locator)), String(pattern));
const started = (s: any) => until(async () => (await s.calls('ai_start')).length + (await s.calls('ai.ask')).length + (await s.calls('ai.improve')).length + (await s.calls('ai.check')).length, 'the job started');
const suggestion = 'Suggested words';
const finish = (s: any, words: string) => s.F((text: string) => { const job: any = Object.values((self as any).F.jobs).pop(); job.state = 'done'; job.result = { ok: true, output: { results: job.input.comments.map((one: any) => ({ key: one.key, text })) } }; }, words);

async function improve(s: any, page: any, n: number) {
  await page.menu(n, 'Improve with AI');
  await (page as any).block(n).locator('button', { hasText: 'Improve with AI' }).last().click();
  await started(s);
}

test('a status saved after Copy prompt shows', { skip: H.skip }, async (t: import('node:test').TestContext) => {
  const s = await start(t, { rows: [row(1)] });
  const page = await s.open();
  await press(page.block(1), 'Copy prompt');
  await page.block(1).locator('[role=menuitem]', { hasText: 'address this comment' }).click();
  await until(async () => (await s.calls('pr_comments')).length > 1, 'Copy prompt read the comments');
  await setStatus(page, 1, 'Needs work');
  await shows(page.block(1), /Status: Needs work/);
});

test('an open menu stays open when the pull request head is read after the first draw', { skip: H.skip }, async (t: import('node:test').TestContext) => {
  const s = await start(t, { rows: [row(1)], delay: { since_check: 2000 } });
  const page = await s.open();
  await press(page.block(1), 'Set status');
  const item = page.block(1).locator('[role^=menuitem]', { hasText: 'Needs work' });
  await item.waitFor();
  // the menu is open before the helper answers
  await until(async () => (await s.calls('since_check')).length, 'the head was asked for');
  await page.waitForTimeout(2500);
  assert.ok(await item.isVisible(), 'the menu is still open');
});

test('a note, a question and a rewritten suggestion stay through the Checks tab', { skip: H.skip }, async (t: import('node:test').TestContext) => {
  const s = await start(t, { rows: [row(1), row(2), row(3)] });
  const page = await s.open();
  await page.menu(1, 'private note');
  await page.block(1).locator('textarea').fill('a long private note');
  await improve(s, page, 2);
  await finish(s, suggestion);
  await page.block(2).locator('textarea').fill('words I rewrote by hand');
  await page.menu(3, 'Ask AI');
  await page.block(3).locator('input').fill('my long question');
  await page.soft('42/checks', 'checks');
  await page.soft('42');
  await page.block(1).locator('textarea').waitFor();
  assert.strictEqual(await page.block(1).locator('textarea').inputValue(), 'a long private note');
  assert.strictEqual(await page.block(2).locator('textarea').inputValue(), 'words I rewrote by hand');
  assert.strictEqual(await page.block(3).locator('input').inputValue(), 'my long question');
});

test('the last words of a draft reply are saved on a move to another pull request', { skip: H.skip }, async (t: import('node:test').TestContext) => {
  const s = await start(t, { rows: [theirs(4)], drafts: { N9004: { text: 'First draft' } } });
  const page = await s.open();
  await page.block(4).locator('textarea').waitFor();
  // typed and left in one turn, well inside the wait before a save
  await page.evaluate((inner: any) => {
    const field = document.querySelector('[data-prr-block="N9004"]')!.shadowRoot!.querySelector('textarea');
    field!.value = 'First draft and the last words';
    field!.dispatchEvent(new Event('input', { bubbles: true }));
    history.pushState({}, '', '/acme/widgets/pull/43');
    document.querySelector('#repo-content-pjax-container')!.innerHTML = inner;
    document.dispatchEvent(new Event('turbo:load'));
  }, body('conv', []));
  await until(async () => (await s.saved('N9004')).draft?.text === 'First draft and the last words', 'the draft was saved');
});

test('the note box opens with what another tab saved', { skip: H.skip }, async (t: import('node:test').TestContext) => {
  const s = await start(t, { rows: [row(1)] });
  const a = await s.open();
  const b = await s.open();
  await a.bringToFront();
  await a.menu(1, 'private note');
  await a.block(1).locator('textarea').fill('Note from tab A');
  await press(a.block(1), 'Save note');
  await until(async () => (await s.saved('N9001')).note === 'Note from tab A', 'tab A saved');
  await b.bringToFront();
  await b.menu(1, 'private note');
  await b.block(1).locator('textarea').waitFor();
  // the box opens at once and the other tab's words arrive with the read behind it
  await until(async () => (await b.block(1).locator('textarea').inputValue()) === 'Note from tab A', 'the note from tab A');
});

test('Ask AI reads the comment again before it asks', { skip: H.skip }, async (t: import('node:test').TestContext) => {
  const s = await start(t, { rows: [row(1)] });
  const page = await s.open();
  await page.menu(1, 'Ask AI');
  await s.F(() => { (self as any).F.rows[0].body = 'EDITED ON GITHUB'; });
  await page.block(1).locator('input').fill('why?');
  await page.keyboard.press('Enter');
  await started(s);
  assert.match((await s.calls('ai.ask'))[0].input.comments[0].thread.at(-1).body, /EDITED ON GITHUB/);
});

test('a review started from Actions shows on the Reviewers row at once', { skip: H.skip }, async (t: import('node:test').TestContext) => {
  const s = await start(t, { rows: [row(1)] });
  const page = await s.open();
  const main = page.locator('.prr-rr-main');
  await shows(main, /Not reviewed/);
  await press(page.locator('.prr-page-actions'), 'Review tools');
  await page.locator('.prr-menu:popover-open [role=menuitem]', { hasText: 'Run AI review' }).click();
  // the dialog's root is closed: it opens on Cancel
  await page.locator('[data-prr-confirm]').waitFor({ state: 'attached' });
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await shows(main, /Reading the diff/);
});

test('after the extension reloads, the marks and typed words stay and using them says to refresh the page', { skip: H.skip }, async (t: import('node:test').TestContext) => {
  const s = await start(t, { rows: [row(1), row(2)], data: { N9001: { status: 'improve' } } });
  const page = await s.open();
  await shows(page.block(1), /Status: Needs work/);
  await page.menu(2, 'private note');
  await page.block(2).locator('textarea').fill('kept words');
  await s.F(() => { setTimeout(() => chrome.runtime.reload(), 50); }).catch(() => {});
  const asked = page.locator('[data-prr-gone]');
  await until(async () => {
    await press(page.block(1), 'Status:');
    if (await asked.count()) return true;
    await page.keyboard.press('Escape');
    return false;
  }, 'using a mark says to refresh');
  assert.match(await asked.innerText(), /Refresh this page/);
  await press(page.block(2), 'Save note');
  assert.strictEqual(await page.block(2).locator('textarea').inputValue(), 'kept words');
  assert.match(await text(page.block(1)), /Status: Needs work/);
});

test('a dismissed suggestion does not come back while its save is still on the way', { skip: H.skip }, async (t: import('node:test').TestContext) => {
  const s = await start(t, { rows: [row(1)] });
  const page = await s.open();
  await improve(s, page, 1);
  await finish(s, suggestion);
  await page.block(1).locator('textarea').waitFor();
  await s.F(() => { const save = PRR_KEEP.save; PRR_KEEP.save = async (fields) => { await new Promise((r) => setTimeout(r, 4000)); return save(fields); }; });
  await page.block(1).locator('button[aria-label="Close"]').click();
  const asked = (await s.calls('ai.job')).length;
  await page.touch();
  // it is kept, marked as closed
  await until(async () => String((await s.saved('N9001')).suggestion).endsWith('=x'), 'saved');
  assert.strictEqual((await s.calls('ai.job')).length, asked);
  assert.strictEqual(await page.block(1).locator('textarea').count(), 0);
});

test('putting a suggestion in GitHub\u2019s box marks the comment ready', { skip: H.skip }, async (t: import('node:test').TestContext) => {
  const s = await start(t, { rows: [row(1)], data: { N9001: { status: 'improve' } } });
  const page = await s.open();
  await improve(s, page, 1);
  await finish(s, suggestion);
  await press(page.block(1), 'Put in comment box');
  await shows(page.block(1), /GitHub\u2019s box/);
  // Ready waits until GitHub holds the text: saved there, and the box closed
  await s.F((words: string) => { (self as any).F.rows[0].body = words; }, suggestion);
  await page.evaluate(() => { document.querySelector('#discussion_r9001 textarea[aria-label="Edit"]')!.closest('form')!.style.display = 'none'; });
  await until(async () => (await s.saved('N9001')).status === 'ready', 'the status moved on');
  assert.strictEqual(await page.locator('#discussion_r9001 textarea[aria-label="Edit"]').inputValue(), suggestion);
  await shows(page.block(1), /Status: Ready/);
});

async function cancels(s: any, page: import('playwright').Page, n: number) {
  await started(s);
  await shows((page as any).block(n), /Cancel/);
  await press((page as any).block(n), 'Cancel');
  await until(async () => (await s.calls('ai_cancel')).concat(await s.calls('ai.cancel')).some((c: any) => c.job === 'job1'), 'the job was cancelled');
  await until(async () => !(await (page as any).block(n).locator('.prr-spinner').count()), 'nothing waits');
}

test('a waiting Improve can be cancelled, and is not picked up again', { skip: H.skip }, async (t: import('node:test').TestContext) => {
  const s = await start(t, { rows: [row(1)], jobState: 'waiting' });
  const page = await s.open();
  await improve(s, page, 1);
  await until(async () => /^job1\b/.test((await s.saved('N9001')).suggestion), 'the job was remembered');
  await cancels(s, page, 1);
  await until(async () => !(await s.saved('N9001')).suggestion, 'forgotten');
  await page.block(1).locator('input').waitFor();
});

test('a waiting Ask AI can be cancelled', { skip: H.skip }, async (t: import('node:test').TestContext) => {
  const s = await start(t, { rows: [row(1)], jobState: 'waiting' });
  const page = await s.open();
  await page.menu(1, 'Ask AI');
  await page.block(1).locator('input').fill('why?');
  await page.keyboard.press('Enter');
  await cancels(s, page, 1);
  await page.block(1).locator('input').waitFor();
});

test('a waiting Check with AI can be cancelled', { skip: H.skip }, async (t: import('node:test').TestContext) => {
  const s = await start(t, { rows: [row(4, { pending: false })], jobState: 'waiting', since: { comments: { 9004: { changed: true, newer_commits: 1, newer_reply: false } } } });
  const page = await s.open();
  await press(page.block(4), 'Check changes with AI');
  await cancels(s, page, 4);
  await page.block(4).locator('button', { hasText: 'Check changes with AI' }).waitFor();
});

test('Stop shows only for a run that can be stopped, and says when nothing was', { skip: H.skip }, async (t: import('node:test').TestContext) => {
  const running = { stage: 'Reading the diff', stage_key: '', done: null, of: null, started_at: '2026-12-20T10:00:00Z', elapsed_seconds: 0, quiet_seconds: 0, can_stop: false };
  const s = await start(t, { rows: [row(1)], status: { running } });
  const page = await s.open();
  const main = page.locator('.prr-rr-main');
  await shows(main, /Reading the diff/);
  assert.strictEqual(await main.locator('button', { hasText: 'Stop' }).count(), 0);
  await s.F(() => { (self as any).F.status.running.can_stop = true; (self as any).F.stops = false; });
  const again = await s.open();
  await press(again.locator('.prr-rr-main'), 'Stop');
  await shows(again.locator('.prr-rr-host'), /Nothing was stopped\. The review has already ended or was not started from here\./);
});

test('Delete all says why each kept comment stays', { skip: H.skip }, async (t: import('node:test').TestContext) => {
  const s = await start(t, { rows: [row(1)], kept: 2 });
  const page = await s.open();
  await press(page.locator('.prr-page-actions'), 'Review tools');
  await page.locator('.prr-menu:popover-open [role=menuitem]', { hasText: 'Delete all AI comments' }).click();
  const dialog = page.locator('[data-prr-confirm]');
  await dialog.waitFor({ state: 'attached' });
  assert.match(await dialog.getAttribute('data-prr-dialog'), /including 2 AI comments that were edited or whose review is no longer saved\./);
});

const bar = (page: import('playwright').Page) => page.locator('.js-resolvable-timeline-thread-container > .prr-block, .js-inline-comments-container .prr-block.prr-thread');
const labels = (page: import('playwright').Page) => page.locator('.prr-thread').getByRole('button').allTextContents();
// GitHub's button is covered by the status dropdown, so ours is the thread's last row
const edges = (page: import('playwright').Page) => page.evaluate(() => {
  const card = document.querySelector('.js-resolvable-timeline-thread-container')!.getBoundingClientRect(), theirs = document.querySelector('.resolve-row button')!;
  const actions = document.querySelector('.prr-thread')!.shadowRoot!.querySelector('.prr-actions')!.lastElementChild!.getBoundingClientRect();
  return { right: card.right - actions.right, foot: card.bottom - actions.bottom, covered: !theirs.getClientRects().length };
});

test('a thread has one row of buttons, which stands in for GitHub\'s Resolve conversation', async (t: import('node:test').TestContext) => {
  const first = row(1, { pending: false, resolve: true });
  first.replies = [row(2, { pending: false, thread: 'T1', reply: true })];
  const gh = await start(t, { rows: [first, first.replies[0]], data: { N9002: { status: 'addressed' } } });
  const page = await gh.open();
  await bar(page).first().waitFor();
  assert.strictEqual(await page.locator('.prr-thread').count(), 1, 'one set for two comments');
  await until(async () => (await labels(page)).some((x: any) => /Addressed/.test(x)), "a reply's saved status shows for the thread");
  assert.strictEqual(await page.locator('.js-comments-holder').getByRole('button', { name: /Status|addressed|Copy prompt/i }).count(), 0, 'none under a comment');
  for (const width of [1200, 420]) {
    await page.setViewportSize({ width, height: 800 });
    await until(async () => { const e = await edges(page); return e.covered && e.right >= 7 && e.right <= 18; }, 'at the right of the thread at ' + width);
  }
  await page.setViewportSize({ width: 1200, height: 800 });
  await until(async () => { const e = await edges(page); return e.foot >= 7 && e.foot <= 18; }, 'at its foot');
  if (process.env.SHOTS) {
    for (const scheme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme: scheme });
      for (const width of [1200, 420]) {
        await page.setViewportSize({ width, height: 800 });
        await new Promise((r) => setTimeout(r, 300));
        await page.locator('.js-resolvable-timeline-thread-container').screenshot({ path: process.env.SHOTS + '/thread-' + scheme + '-' + width + '.png' });
      }
    }
  }
  await page.evaluate(() => { document.querySelector('.inline-comment-form-container')!.innerHTML = '<textarea rows="5"></textarea><button>Comment</button>'; });
  await until(async () => { const e = await edges(page); return e.covered && e.foot >= 7 && e.foot <= 18; }, 'still there with the reply box open');
  assert.strictEqual(await page.locator('.prr-thread').count(), 1);
});

test('a thread with no Resolve conversation gets a row of its own, once, after GitHub redraws it', async (t: import('node:test').TestContext) => {
  const gh = await start(t, { rows: [row(1, { pending: false })] });
  const page = await gh.open();
  await page.locator('.prr-thread').waitFor();
  assert.strictEqual(await page.locator('.inline-comment-form-container + .prr-thread.prr-own').count(), 1);
  await page.evaluate(() => { const box = document.querySelector('.js-comments-holder'); box!.innerHTML = box!.innerHTML.replace(/<div[^>]*data-prr-block[^>]*><\/div>/g, ''); });
  await until(async () => (await page.locator('.prr-thread').count()) === 1, 'one row again');
  if (process.env.SHOTS) await page.locator('.js-resolvable-timeline-thread-container').screenshot({ path: process.env.SHOTS + '/thread-own.png' });
});

test('Addressed keeps the latest comment seen, shows a newer reply, and stays', async (t: import('node:test').TestContext) => {
  const first = theirs(1), late = theirs(5);
  first.replies = [row(2, { pending: false, ai: false, thread: 'T1', reply: true })];
  Object.assign(late, { thread: 'T1', reply: true });
  const gh = await start(t, { rows: [first, first.replies[0]] });
  const page = await gh.open();
  const status = page.locator('.prr-thread [data-act="status"]');
  await until(async () => (await status.count()) === 1 && (await status.innerText()) === 'Status: Open', 'a thread someone else started has a status');
  await status.click();
  await page.getByRole('menuitemradio', { name: 'Addressed', exact: true }).click();
  await until(async () => (await gh.saved('N9001')).status === 'addressed', 'saved on the first comment');
  assert.strictEqual((await gh.saved('N9001')).seen_id, '9002');
  assert.strictEqual(await page.locator('.prr-tag-new').count(), 0);
  await gh.F((r: any) => { (self as any).F.rows.push(r); }, late);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await until(async () => (await page.locator('.prr-tag-new').count()) === 1, 'New reply shows');
  assert.strictEqual(await status.innerText(), 'Status: Addressed');
  // marked again before GitHub draws the reply: it has still not been seen
  await status.click();
  await page.getByRole('menuitemradio', { name: 'Open', exact: true }).click();
  await until(async () => (await status.innerText()) === 'Status: Open', 'Open again');
  await status.click();
  await page.getByRole('menuitemradio', { name: 'Addressed', exact: true }).click();
  await until(async () => (await gh.saved('N9001')).seen_id === '9002', 'only what the page shows counts as seen');
  assert.strictEqual(await page.locator('.prr-tag-new').count(), 1);
});

test('a pending reply\u2019s status leaves the thread Addressed', async (t: import('node:test').TestContext) => {
  const first = theirs(1);
  first.replies = [row(2, { ai: false, thread: 'T1', reply: true })];
  const gh = await start(t, { rows: [first, first.replies[0]], data: { N9001: { status: 'addressed', seen_id: '9001' } } });
  const page = await gh.open();
  const status = page.locator('.prr-thread [data-act="status"]');
  await until(async () => (await status.count()) === 1 && (await status.innerText()) === 'Status: Addressed', 'the conversation keeps its own');
  await status.click();
  await page.getByRole('menuitemradio', { name: 'Ready', exact: true }).click();
  await until(async () => (await gh.saved('N9002')).status === 'ready', 'saved on the reply');
  assert.strictEqual((await gh.saved('N9001')).status, 'addressed');
  const at = await page.locator('.prr-thread .prr-copy .prr-button').boundingBox();
  assert.ok(at!.width < 60, 'Copy prompt is its icon and caret');
  assert.match((await page.locator('.prr-thread .prr-copy .prr-button').getAttribute('title'))!, /Copy prompt/);
});
