// What a person typed or marked stays, through tab changes, failed reads and a second tab. The whole extension runs,
// with a stand-in helper in the service worker that keeps what it is told.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const H = require('./harness.js');

const BASE = 'https://github.com/acme/widgets/pull/';

function comment(r) {
  return `<div id="discussion_r${r.id}" class="timeline-comment-group js-comment review-comment ${r.pending ? 'js-pending-review-comment' : ''}">
  <div class="clearfix"><h3 class="timeline-comment-header"><strong><a class="author" href="#">${r.author}</a></strong> ${r.pending ? '<span title="Label: Pending" class="Label">Pending</span>' : ''}</h3>
  <div class="timeline-comment-actions"><details class="details-overlay"><summary class="timeline-comment-action" aria-haspopup="menu" role="button"><svg class="octicon octicon-kebab-horizontal" width="16" height="16"></svg></summary>
  <details-menu class="dropdown-menu" role="menu" src="/x"><button type="button" class="dropdown-item" role="menuitem">Quote reply</button></details-menu></details></div></div>
  <div class="edit-comment-hide"><div class="comment-body markdown-body js-comment-body"><p>${r.body}</p></div></div>
  <form class="js-comment-update"><textarea aria-label="Edit">${r.body}</textarea></form></div>`;
}
const threads = (rows) => rows.map((r) => `<div class="js-comment-container js-resolvable-timeline-thread-container"><a class="text-mono" href="#">${r.path}</a><table class="diff-table"><tr><td class="blob-num" data-line-number="${r.line}"></td><td class="blob-code">code</td></tr></table><div class="js-inline-comments-container"><div class="js-line-comments"><div class="js-comments-holder">${comment(r)}</div><div class="inline-comment-form-container"><button>Reply</button></div></div></div></div>`).join('');

const [SHELL, INNER] = H.fixture('classic-conversation.html').split('<div id="repo-content-pjax-container">');
function body(tab, rows) {
  if (tab === 'checks') return '<div class="js-check-suites-sidebar">Checks</div>';
  const inner = INNER.split('</body>')[0].replace(/<\/div>\s*$/, '');
  return inner.replace('SECRET-DESC-TEXT</p></div>\n    </div>', 'SECRET-DESC-TEXT</p></div>\n    </div>' + threads(rows));
}

const row = (n, more) => Object.assign({ id: 9000 + n, node_id: 'N' + (9000 + n), author: 'secretperson', mine: true, pending: true, body: 'Comment number ' + n, ai: true, review: 'k', finding: 'f' + n, thread: 'T' + n, resolved: false, path: 'src/a.ts', line: n * 3, old: false }, more);
const theirs = (n) => row(n, { author: 'sam', mine: false, pending: false, ai: false });

// runs in the service worker
function install(init) {
  const s = self.F = Object.assign({ rows: [], jobs: {}, status: {}, delay: {}, since: null, made: 0, jobState: 'running', stops: true, kept: 0 }, init);
  self.CALLS = [];
  const c = (v) => JSON.parse(JSON.stringify(v));
  const ops = {
    pr_comments: () => ({ viewer: 'secretperson', author: 'someone', state: 'open', comments: c(s.rows), data: {}, commands: 'ok' }),
    comment_update: (m) => { s.rows.find((x) => x.node_id === m.node_id).body = m.text; return { updated: true, node_id: m.node_id, body: m.text }; },
    ai_start: (m) => { const job = 'job' + (++s.made); s.jobs[job] = { job, job_state: s.jobState, about: m.about ?? '', supplied: [] }; return { started: true, job, job_state: s.jobState }; },
    ai_result: (m) => {
      if (m.job) return c(s.jobs[m.job]);
      return m.kind ? { job: null } : { answer_command: 'ok' };
    },
    ai_cancel: () => ({ cancelled: true }),
    delete_ai: () => ({ ids: s.rows.map((r) => r.node_id), kept: s.kept }),
    reply_facts: (m) => ({ facts: Object.fromEntries(m.comment_ids.map((id) => [String(id), { id, path: 'src/a.ts', line: 12, thread: [{ author: 'sam', body: 'x' }], commits: [{ touches: true }] }])) }),
    since_check: () => Object.assign({ head: 'c'.repeat(40), review: null, force_pushed: false, new_commits: 0, since_command: true, comments: {} }, s.since),
    review_status: () => Object.assign({ running: null, last: null, review: null, comments: null, unreadable: [], commands: 'ok', limits: { running: 0, max: 3 } }, c(s.status)),
    github_info: () => ({ login: 'secretperson', state: 'OPEN', author: 'someone', head: 'a'.repeat(40), own: false, unavailable: '' }),
    list_reviews: () => ({ reviews: [], pick: '', pick_matches_head: false, unreadable: [] }),
    pending_comments: () => ({ key: 'k', comments: [], total: 0 }),
    walkthrough_get: () => ({ answer_command: 'ok', run: null, walkthrough: null, stale: false, since: 0 }),
    pr_checks: () => ({}),
    start_review: () => { s.status.running = { stage: 'Reading the diff', stage_key: '', done: null, of: null, started_at: '2026-12-20T10:00:00Z', elapsed_seconds: 0, quiet_seconds: 0, can_stop: true }; return { started: true }; },
    cancel_review: () => (s.stops ? { cancelled: true } : { cancelled: false, reason: 'not-running' })
  };
  self.PRR_PROVIDER.handle = async (m) => {
    const type = m.type.slice(3);
    if (type === 'hello') return { ok: true, ai: { state: 'ready', jobs: ['improve', 'ask', 'reply', 'check'] } };
    self.CALLS.push({ op: m.type, f: m });
    if (['improve', 'ask', 'reply', 'check'].includes(type)) { const job = 'job' + (++s.made); s.jobs[job] = { ok: true, job, state: s.jobState, input: m.input }; return { ok: true, job, state: s.jobState }; }
    if (type === 'job') return s.jobs[m.job] ? c(s.jobs[m.job]) : { ok: false, state: 'lost' };
    return { ok: true };
  };
  chrome.runtime.sendNativeMessage = (_n, m, cb) => {
    self.CALLS.push({ op: m.op, f: m });
    const out = ops[m.op] ? Object.assign({ v: 2, ok: true }, ops[m.op](m)) : { v: 2, ok: false, state: 'bad-op', detail: m.op };
    setTimeout(() => cb(out), s.delay[m.op] ?? 20);
  };
}

async function until(check, what) {
  const end = Date.now() + 20000;
  while (!(await check())) {
    if (Date.now() > end) assert.fail('never happened: ' + what);
    await new Promise((r) => setTimeout(r, 50));
  }
}

async function start(t, init) {
  const ctx = await H.launch('light');
  t.after(() => ctx.close());
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'https://github.com' });
  const sw = ctx.serviceWorkers()[0];
  await sw.evaluate(install, init);
  // what you keep is in the browser's storage: statuses and drafts are put there first, and read from there
  const KEY = 'prr.comments.acme/widgets#42';
  const kept = {};
  Object.entries(init.data ?? {}).forEach(([node, entry]) => { kept[node] = Object.assign({}, entry); });
  Object.entries(init.drafts ?? {}).forEach(([node, draft]) => { kept[node] = Object.assign({}, kept[node], { draft }); });
  if (Object.keys(kept).length) await sw.evaluate(([key, comments]) => chrome.storage.local.set({ [key]: { schema: 1, comments } }), [KEY, kept]);
  return {
    F: (fn, arg) => sw.evaluate(fn, arg),
    saved: (node) => sw.evaluate(async ([key, id]) => ({ ...(await chrome.storage.local.get(key))[key]?.comments[id] }), [KEY, node]),
    calls: (op) => sw.evaluate((o) => self.CALLS.filter((c) => c.op === o).map((c) => c.f), op),
    async open() {
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(String(e)));
      t.after(() => assert.deepStrictEqual(errors, []));
      await page.route('**/*', (route) => (route.request().resourceType() === 'document'
        ? route.fulfill({ contentType: 'text/html', body: SHELL + '<div id="repo-content-pjax-container">' + body('conv', init.rows) + '</div></body></html>' }) : route.abort()));
      await page.goto(BASE + '42', { waitUntil: 'domcontentloaded' });
      page.block = (n) => page.locator(`[data-prr-block="N${9000 + n}"]`);
      page.menu = async (n, words) => {
        await page.evaluate((id) => { document.querySelector('#discussion_r' + id + ' details').open = true; }, 9000 + n);
        await page.locator(`#discussion_r${9000 + n} .prr-menu-item`, { hasText: words }).click();
      };
      // GitHub's own tab change: the address and the body change, the document stays
      page.soft = async (path, tab = 'conv') => {
        await page.evaluate(([to, inner]) => { history.pushState({}, '', to); document.querySelector('#repo-content-pjax-container').innerHTML = inner; document.dispatchEvent(new Event('turbo:load')); }, ['/acme/widgets/pull/' + path, body(tab, init.rows)]);
        if (tab === 'checks') await page.waitForFunction(() => document.documentElement.dataset.prrState === 'idle');
        else await page.locator('[data-prr-block]').first().waitFor({ state: 'attached' });
      };
      page.touch = () => page.evaluate(() => document.body.append(document.createElement('i')));
      await page.locator('.prr-page-actions').waitFor();
      return page;
    }
  };
}

const press = (scope, words) => scope.locator('button', { hasText: words }).first().click();
const setStatus = async (page, n, words) => {
  await press(page.block(n), /Set status|Status:/);
  await page.block(n).locator('[role^=menuitem]', { hasText: words }).last().click();
};
// a block is a shadow host, so its own innerText is empty
const text = async (locator) => (await locator.evaluateAll((all) => {
  const deep = (el) => [el.shadowRoot, ...el.childNodes].filter(Boolean).map((n) => {
    if (n.nodeType === 3) return n.data;
    return n.nodeName === 'STYLE' ? '' : deep(n);
  }).join('');
  return all.map(deep);
})).join(' ').replace(/\s+/g, ' ');
const shows = (locator, pattern) => until(async () => pattern.test(await text(locator)), String(pattern));
const started = (s) => until(async () => (await s.calls('ai_start')).length + (await s.calls('ai.ask')).length + (await s.calls('ai.improve')).length + (await s.calls('ai.check')).length, 'the job started');
const suggestion = 'Suggested words';
const finish = (s, words) => s.F((text) => { const job = Object.values(self.F.jobs).pop(); job.state = 'done'; job.result = { ok: true, output: { results: job.input.comments.map((one) => ({ key: one.key, text })) } }; }, words);

async function improve(s, page, n) {
  await page.menu(n, 'Improve with AI');
  await page.block(n).locator('button', { hasText: 'Improve with AI' }).last().click();
  await started(s);
}

test('a status saved after Copy prompt shows', { skip: H.skip }, async (t) => {
  const s = await start(t, { rows: [row(1)] });
  const page = await s.open();
  await press(page.block(1), 'Copy prompt');
  await page.block(1).locator('.prr-anchor').first().locator('[role=menuitem]').first().click();
  await until(async () => (await s.calls('pr_comments')).length > 1, 'Copy prompt read the comments');
  await setStatus(page, 1, 'Needs work');
  await shows(page.block(1), /Status: Needs work/);
});

test('a note, a question and a rewritten suggestion stay through the Checks tab', { skip: H.skip }, async (t) => {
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

test('the last words of a draft reply are saved on a move to another pull request', { skip: H.skip }, async (t) => {
  const s = await start(t, { rows: [theirs(4)], drafts: { N9004: { text: 'First draft' } } });
  const page = await s.open();
  await page.block(4).locator('textarea').waitFor();
  // typed and left in one turn, well inside the wait before a save
  await page.evaluate((inner) => {
    const field = document.querySelector('[data-prr-block="N9004"]').shadowRoot.querySelector('textarea');
    field.value = 'First draft and the last words';
    field.dispatchEvent(new Event('input', { bubbles: true }));
    history.pushState({}, '', '/acme/widgets/pull/43');
    document.querySelector('#repo-content-pjax-container').innerHTML = inner;
    document.dispatchEvent(new Event('turbo:load'));
  }, body('conv', []));
  await until(async () => (await s.saved('N9004')).draft?.text === 'First draft and the last words', 'the draft was saved');
});

test('the note box opens with what another tab saved', { skip: H.skip }, async (t) => {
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

test('Ask AI reads the comment again before it asks', { skip: H.skip }, async (t) => {
  const s = await start(t, { rows: [row(1)] });
  const page = await s.open();
  await page.menu(1, 'Ask AI');
  await s.F(() => { self.F.rows[0].body = 'EDITED ON GITHUB'; });
  await page.block(1).locator('input').fill('why?');
  await page.keyboard.press('Enter');
  await started(s);
  assert.match((await s.calls('ai.ask'))[0].input.comments[0].thread.at(-1).body, /EDITED ON GITHUB/);
});

test('a review started from Actions shows on the Reviewers row at once', { skip: H.skip }, async (t) => {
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

test('after the extension reloads, the marks stay and the words say to reload the page', { skip: H.skip }, async (t) => {
  const s = await start(t, { rows: [row(1), row(2)], data: { N9001: { status: 'improve' } } });
  const page = await s.open();
  await shows(page.block(1), /Status: Needs work/);
  await page.menu(2, 'private note');
  await page.block(2).locator('textarea').fill('kept words');
  await s.F(() => { setTimeout(() => chrome.runtime.reload(), 50); }).catch(() => {});
  await until(async () => {
    await setStatus(page, 2, 'Ready');
    return /Could not save the status\. Reload this page to finish the update\./.test(await text(page.block(2)));
  }, 'the status failure says to reload');
  await press(page.block(2), 'Save note');
  await shows(page.block(2), /Copy your text\. Reload this page/);
  // past the minute a read is kept for
  await page.evaluate(() => { const real = Date.now.bind(Date); Date.now = () => real() + 120000; });
  await page.touch();
  await press(page.block(1), 'Status:');
  assert.match(await text(page.block(1)), /Status: Needs work/);
});

test('a dismissed suggestion does not come back while its save is still on the way', { skip: H.skip }, async (t) => {
  const s = await start(t, { rows: [row(1)] });
  const page = await s.open();
  await improve(s, page, 1);
  await finish(s, suggestion);
  await page.block(1).locator('textarea').waitFor();
  await s.F(() => { const save = PRR_KEEP.save; PRR_KEEP.save = async (fields) => { await new Promise((r) => setTimeout(r, 4000)); return save(fields); }; });
  await page.block(1).locator('button[aria-label="Close"]').click();
  const asked = (await s.calls('ai.job')).length;
  await page.touch();
  await until(async () => !(await s.saved('N9001')).suggestion, 'saved');
  assert.strictEqual((await s.calls('ai.job')).length, asked);
  assert.strictEqual(await page.block(1).locator('textarea').count(), 0);
});

test('putting a suggestion in GitHub\u2019s box marks the comment ready', { skip: H.skip }, async (t) => {
  const s = await start(t, { rows: [row(1)], data: { N9001: { status: 'improve' } } });
  const page = await s.open();
  await improve(s, page, 1);
  await finish(s, suggestion);
  await press(page.block(1), 'Put in comment box');
  await until(async () => (await s.saved('N9001')).status === 'ready', 'the status moved on');
  assert.strictEqual(await page.locator('#discussion_r9001 textarea[aria-label="Edit"]').inputValue(), suggestion);
  await shows(page.block(1), /Status: Ready/);
});

async function cancels(s, page, n) {
  await started(s);
  await shows(page.block(n), /Cancel/);
  await press(page.block(n), 'Cancel');
  await until(async () => (await s.calls('ai_cancel')).concat(await s.calls('ai.cancel')).some((c) => c.job === 'job1'), 'the job was cancelled');
  await until(async () => !(await page.block(n).locator('.prr-spinner').count()), 'nothing waits');
}

test('a waiting Improve can be cancelled, and is not picked up again', { skip: H.skip }, async (t) => {
  const s = await start(t, { rows: [row(1)], jobState: 'waiting' });
  const page = await s.open();
  await improve(s, page, 1);
  await until(async () => (await s.saved('N9001')).suggestion === 'job1', 'the job was remembered');
  await cancels(s, page, 1);
  await until(async () => !(await s.saved('N9001')).suggestion, 'forgotten');
  await page.block(1).locator('input').waitFor();
});

test('a waiting Ask AI can be cancelled', { skip: H.skip }, async (t) => {
  const s = await start(t, { rows: [row(1)], jobState: 'waiting' });
  const page = await s.open();
  await page.menu(1, 'Ask AI');
  await page.block(1).locator('input').fill('why?');
  await page.keyboard.press('Enter');
  await cancels(s, page, 1);
  await page.block(1).locator('input').waitFor();
});

test('a waiting Check with AI can be cancelled', { skip: H.skip }, async (t) => {
  const s = await start(t, { rows: [row(4, { pending: false })], jobState: 'waiting', since: { comments: { 9004: { changed: true, newer_commits: 1, newer_reply: false } } } });
  const page = await s.open();
  await press(page.block(4), 'Check with AI');
  await cancels(s, page, 4);
  await page.block(4).locator('button', { hasText: 'Check with AI' }).waitFor();
});

test('Stop shows only for a run that can be stopped, and says when nothing was', { skip: H.skip }, async (t) => {
  const running = { stage: 'Reading the diff', stage_key: '', done: null, of: null, started_at: '2026-12-20T10:00:00Z', elapsed_seconds: 0, quiet_seconds: 0, can_stop: false };
  const s = await start(t, { rows: [row(1)], status: { running } });
  const page = await s.open();
  const main = page.locator('.prr-rr-main');
  await shows(main, /Reading the diff/);
  assert.strictEqual(await main.locator('button', { hasText: 'Stop' }).count(), 0);
  await s.F(() => { self.F.status.running.can_stop = true; self.F.stops = false; });
  const again = await s.open();
  await press(again.locator('.prr-rr-main'), 'Stop');
  await shows(again.locator('.prr-rr-host'), /Nothing was stopped\. The review has already ended or was not started from here\./);
});

test('Delete all says why each kept comment stays', { skip: H.skip }, async (t) => {
  const s = await start(t, { rows: [row(1)], kept: 2 });
  const page = await s.open();
  await press(page.locator('.prr-page-actions'), 'Review tools');
  await page.locator('.prr-menu:popover-open [role=menuitem]', { hasText: 'Delete all AI comments' }).click();
  const dialog = page.locator('[data-prr-confirm]');
  await dialog.waitFor({ state: 'attached' });
  assert.match(await dialog.getAttribute('data-prr-dialog'), /2 AI comments also stay\. You edited them, or their review is no longer saved\./);
});
