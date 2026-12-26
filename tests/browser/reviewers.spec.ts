// Specs for the AI review row under Reviewers, run against a stand-in helper. Nothing here can bill: no claude, no gh, no GitHub.
// PRR_PLAYWRIGHT and PRR_CHROME choose the packages. PRR_SHOTS is a folder for screenshots.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const H = require('./harness.ts');

const PR_URL = 'https://github.com/acme/widgets/pull/42';
const HEAD = 'a'.repeat(40);
const OLD_HEAD = 'b'.repeat(40);
const SHOTS = String(process.env.PRR_SHOTS ?? '');
const skip = H.skip;
const ROW = '[data-prr-row="claude"]';
const REVIEWED = () => (document.querySelector('[data-prr-row="claude"]') as HTMLElement)!.dataset.prrState === 'reviewed';
const inWindow = (gap: number) => (gap > 4000 ? gap < 7500 : false);

const launch = (scheme: any, ai: any) => H.launch(scheme, ai);

function installStub(fx: any) {
  self.__fx = fx;
  self.__calls = [];
  chrome.runtime.sendNativeMessage = (((_name: any, msg: any, cb: any) => {
    const f = self.__fx;
    self.__calls.push({ op: msg.op, caller: msg.caller, at: Date.now(), fields: msg });
    const ok = (extra: any) => Object.assign({ v: 2, ok: true }, extra);
    const bad = (state: string, detail: string) => ({ v: 2, ok: false, state, detail });
    const copy = (value: any) => JSON.parse(JSON.stringify(value));
    let reply;
    if (f.down) reply = bad(f.down, 'down');
    else if (msg.op === 'hello') reply = ok({ commands: f.status.commands ?? 'ok' });
    else if (msg.op === 'review_status') reply = ok(copy(f.status));
    else if (msg.op === 'github_info') reply = ok(copy(f.info));
    else if (msg.op === 'start_review') {
      reply = ok(copy(f.start));
      if (reply.started) f.status.running = { stage: 'reading the pull request', stage_key: 'reading', done: null, of: null, started_at: '2026-12-20T10:00:00Z', can_stop: true, elapsed_seconds: 1 };
    } else if (msg.op === 'cancel_review') {
      f.status.running = null;
      f.status.last = { state: 'cancelled', reason: '', started_at: new Date(Date.now() - 1000).toISOString().slice(0, 19) + 'Z', finished_at: '', log_tail: [] };
      reply = ok({ cancelled: true });
    } else if (msg.op === 'get_review') {
      reply = ok({ review: { id: 'rev-1', key: 'k', head_sha: 'a'.repeat(40), title: 'T' }, verdict: { decision: 'Request changes', counts: {} }, findings: f.findings, next: null, total: f.findings.length, skipped: 0 });
    } else if (msg.op === 'list_reviews') {
      reply = ok({ pick: f.status.review ? 'rev-1' : '', reviews: f.status.review ? [{ id: 'rev-1', owner: 'acme', repo: 'widgets', pr: '42', head_sha: 'a'.repeat(40), created_at: '2026-12-20T10:00:00Z', findings: 2 }] : [] });
    } else if (msg.op === 'pending_comments') reply = ok({ key: 'k', comments: [], others: [], total: f.total ?? 0, unavailable: f.unread ?? '' });
    else reply = bad('bad-op', msg.op);
    setTimeout(() => cb(reply), 5);
  }) as any);
}

const L = require('./layout.ts');
const REVIEW = { id: 'rev-1', head_sha: HEAD, created_at: '2026-12-20T10:00:00Z', findings: 2, matches_head: true, decision: 'Request changes', rules: 41 };
const base = () => ({
  status: { running: null, last: null, review: null, preset: 'standard', estimate: { percent: null }, limits: { running: 0, max: 3 } },
  info: { login: 'secretperson', state: 'OPEN', author: 'someone', head: HEAD, own: false, unavailable: '' },
  start: { started: true, pid: 1, limit: 3 },
  findings: [{ id: 'f1', path: 'a.ts', line: 1, body: 'First finding.\n\n<!-- pr-review:1 review=rev-1 finding=f1 -->' }, { id: 'f2', path: 'b.ts', line: 2, body: 'Second finding.' }]
});

async function session(scheme: any, shape?: any, options?: any) {
  const given = options ?? {};
  const ctx = await launch(scheme, given.ai);
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'https://github.com' }).catch(() => {});
  const worker = ctx.serviceWorkers()[0];
  const fx = base();
  if (shape) shape(fx);
  await worker.evaluate(installStub, fx);
  const page = await H.open(ctx, PR_URL, given.html ?? H.fixture('classic-conversation.html'));
  const calls = (op: any) => worker.evaluate((name: any) => self.__calls.filter((c: any) => c.op === name).map((c: any) => ({ op: c.op, caller: c.caller, at: c.at, fields: c.fields })), op);
  const all = () => worker.evaluate(() => self.__calls.map((c: any) => ({ op: c.op, caller: c.caller, at: c.at })));
  const set = (change: any) => worker.evaluate((c: any) => { Object.assign(self.__fx.status, c); }, change);
  const poke = () => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  if (given.row !== false) await page.waitForSelector(ROW + ' .prr-rr-state', { timeout: 10000 });
  return { ctx, worker, page, calls, all, set, poke };
}

const DIRECT = ROW + ' .prr-rr-btn';
const MENU = ROW + ' .prr-rr-menu button.prr-button';
const direct = (s: any) => s.page.locator(DIRECT).allInnerTexts();
const items = (s: any) => s.page.locator(ROW + ' .prr-menu-label').allTextContents();
const linkTexts = (s: any) => s.page.locator(ROW + ' a.prr-rr-link').allInnerTexts();
async function choose(s: any, label: string) {
  await s.page.locator(MENU).click();
  await s.page.locator(ROW + ' [role=menuitem]', { hasText: label }).click();
}
const until = (page: import('playwright').Page, check: any) => page.waitForFunction(check, null, { timeout: 10000 });
const stateText = (s: any) => s.page.locator(ROW + ' .prr-rr-state').innerText();
const stateKey = (s: any) => s.page.locator(ROW).getAttribute('data-prr-state');
const dialogText = (s: any) => s.page.locator('[data-prr-confirm]').getAttribute('data-prr-dialog');

async function openDialog(s: any) {
  await s.page.locator(ROW + ' button').click();
  await s.page.waitForSelector('[data-prr-confirm="open"]', { state: 'attached' });
}

async function shoot(s: any, name: string, theme: string) {
  await s.page.evaluate((mode: string) => {
    document.documentElement.setAttribute('data-color-mode', mode);
    const found = document.getElementById('shot-style');
    const style = found ?? document.head.appendChild(Object.assign(document.createElement('style'), { id: 'shot-style' }));
    const back = mode === 'dark' ? '#0d1117' : '#fff';
    const fore = mode === 'dark' ? '#f0f6fc' : '#1f2328';
    style.textContent = 'body{margin:0;background:' + back + ';color:' + fore + ';font:12px -apple-system,Segoe UI,sans-serif}#partial-discussion-sidebar{width:296px;padding:16px;box-sizing:border-box}';
  }, theme);
  await s.page.waitForTimeout(150);
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await s.page.locator('#partial-discussion-sidebar').screenshot({ path: path.join(SHOTS, 'm1-' + name + '-' + theme + '.png') });
}

test('the row is added under Reviewers like GitHub draws one: icon, name, state, Review', { skip }, async () => {
  const s = await session('light');
  try {
    assert.equal(await s.page.evaluate(() => document.documentElement.dataset.prrReviewersState), 'row');
    assert.equal(await s.page.locator('#partial-discussion-sidebar ' + ROW).count(), 1);
    assert.equal(await s.page.locator(ROW + ' .prr-rr-name').innerText(), 'AI review');
    const mark = s.page.locator(ROW + ' .prr-rr-avatar');
    assert.equal(await mark.locator('svg').count(), 1);
    assert.match(await mark.evaluate((n: Element) => getComputedStyle(n).backgroundColor), /^rgb\((31, 136, 61|35, 134, 54)\)$/);
    assert.equal(await stateText(s), 'Not reviewed');
    const button = s.page.locator(ROW + ' button');
    assert.equal(await button.count(), 1);
    assert.equal(await button.innerText(), 'Run AI review');
    assert.equal(await button.getAttribute('aria-label'), 'Run AI review of this pull request');
    assert.equal(await s.page.locator(ROW + ' [role=status]').count(), 1, 'a polite live region announces the state');
    const ops = (await s.all()).map((c: any) => c.op);
    assert.ok(ops.includes('review_status'));
    assert.ok(ops.includes('github_info'));
    assert.ok(!ops.includes('start_review'), 'opening the page starts nothing');
    await shoot(s, 'not-reviewed', 'light');
    await shoot(s, 'not-reviewed', 'dark');
  } finally { await s.ctx.close(); }
});

test('the real sidebar (normal layout, signed in): the row follows the form GitHub draws its reviewers in, before the notice and "Still in progress?"', { skip }, async () => {
  const s = await session('light', null, { html: H.fixture('real-conversation.html') });
  const place = () => s.page.evaluate(() => {
    const host = document.querySelector('.prr-rr-host');
    return { after: host!.previousElementSibling!.id, before: host!.nextElementSibling!.className, parent: host!.parentElement!.className.split(' ')[0], last: host!.parentElement!.lastElementChild === host };
  });
  const WANT = { after: 'pull-request-reviewers-form-1234567', before: 'discussion-sidebar-item js-notice', parent: 'discussion-sidebar-item', last: false };
  try {
    assert.equal(await s.page.evaluate(() => document.documentElement.dataset.prrReviewersState), 'row');
    assert.deepEqual(await place(), WANT);
    assert.equal(await s.page.locator('form ' + ROW).count(), 0, 'outside the form, so its Review button submits nothing of GitHub\'s');
    await s.page.evaluate(() => document.querySelector('.prr-rr-host')!.remove());
    await until(s.page, () => document.querySelectorAll('[data-prr-row="claude"]').length === 1);
    assert.deepEqual(await place(), WANT, 'and it comes back to the same place');
  } finally { await s.ctx.close(); }
});

test('Review opens the confirmation; Escape closes it, hands focus back and starts nothing', { skip }, async () => {
  const s = await session('light', );
  try {
    await openDialog(s);
    const text = await dialogText(s);
    assert.match(text, /^Run an AI review of this pull request\? \| This starts your AI reviewer\./);
    assert.match(text, /The comments are added to your pending review\. Nothing is submitted\.$/);
    if (SHOTS) {
      fs.mkdirSync(SHOTS, { recursive: true });
      await s.page.screenshot({ path: path.join(SHOTS, 'm1-dialog-light.png') });
      await s.page.evaluate(() => document.documentElement.setAttribute('data-color-mode', 'dark'));
      await s.page.screenshot({ path: path.join(SHOTS, 'm1-dialog-dark.png') });
    }
    await s.page.keyboard.press('Escape');
    assert.equal(await s.page.locator('[data-prr-confirm]').count(), 0);
    assert.equal(await s.page.evaluate(() => (document.activeElement as HTMLElement)!.dataset.prrAction), 'review', 'focus returns to the Review button');
    assert.equal((await s.calls('start_review')).length, 0);
  } finally { await s.ctx.close(); }
});

test('a script on the page cannot start a review: only a real click or key does', { skip }, async () => {
  const s = await session('light');
  try {
    await s.page.evaluate(() => (document.querySelector('[data-prr-row="claude"] button') as HTMLElement)!.click());
    await s.page.waitForTimeout(300);
    assert.equal(await s.page.locator('[data-prr-confirm]').count(), 0, 'a script click on Review opens nothing');
    await openDialog(s);
    await s.page.evaluate(() => document.querySelector('[data-prr-confirm]')!.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    assert.equal(await s.page.locator('[data-prr-confirm]').count(), 1, 'a script cannot reach the buttons in the closed shadow root');
    assert.equal((await s.calls('start_review')).length, 0);
  } finally { await s.ctx.close(); }
});

test('confirming starts one review for this pull request, shows the stage and offers Stop', { skip }, async () => {
  const s = await session('light');
  try {
    await openDialog(s);
    await s.page.keyboard.press('Tab');
    await s.page.keyboard.press('Enter');
    await until(s.page, () => (document.querySelector('[data-prr-row="claude"]') as HTMLElement)!.dataset.prrState === 'reviewing');
    const started = await s.calls('start_review');
    assert.equal(started.length, 1);
    assert.deepEqual([started[0].fields.owner, started[0].fields.repo, started[0].fields.pr, started[0].caller], ['acme', 'widgets', '42', 'github']);
    assert.match(await stateText(s), /^Reviewing… /);
    await s.set({ running: { stage: 'reviewers reading (2 of 5 done)', stage_key: 'reviewers', done: 2, of: 5, started_at: '', can_stop: true, elapsed_seconds: 40 } });
    await s.poke();
    await until(s.page, () => document.querySelector('[data-prr-row="claude"] .prr-rr-state')!.textContent.includes('2 of 5'));
    assert.equal(await stateText(s), 'Reviewing… reviewers reading (2 of 5 done)');
    assert.equal(await s.page.locator(ROW + ' button').innerText(), 'Stop');
    assert.equal(await s.page.locator(ROW + ' button').getAttribute('aria-label'), 'Stop the review');
    await shoot(s, 'reviewing', 'light');
    await shoot(s, 'reviewing', 'dark');
  } finally { await s.ctx.close(); }
});

test('a start the helper refuses is said in plain words and the row stays as it was', { skip }, async () => {
  const s = await session('light', (fx: any) => { fx.start = { started: false, reason: 'busy-total', limit: 3 }; });
  try {
    await openDialog(s);
    await s.page.keyboard.press('Tab');
    await s.page.keyboard.press('Enter');
    await s.page.waitForSelector(ROW + ' [role=alert]');
    assert.equal(await s.page.locator(ROW + ' [role=alert]').innerText(), 'Three reviews are already running. Wait for one to finish.');
    assert.equal(await stateKey(s), 'not-reviewed');
    assert.equal(await s.page.locator(ROW + ' button').innerText(), 'Run AI review');
  } finally { await s.ctx.close(); }
});

test('the dialog and a refused start use the shared words, and show the helper message', { skip }, async () => {
  const s = await session('light', (fx: any) => { fx.start = { started: false, reason: 'github', message: 'GitHub could not be read. Try again.' }; });
  try {
    await openDialog(s);
    assert.match(await dialogText(s), /^Run an AI review of this pull request\? \|/);
    await s.page.keyboard.press('Tab');
    await s.page.keyboard.press('Enter');
    await s.page.waitForSelector(ROW + ' [role=alert]');
    assert.equal(await s.page.locator(ROW + ' [role=alert]').innerText(), 'GitHub could not be read. Try again.');
  } finally { await s.ctx.close(); }
});

test('one dropdown at the end of the row, level with the name, and no finding is repeated here', { skip }, async () => {
  const s = await session('light', (fx: any) => { fx.status.review = REVIEW; fx.total = 2; });
  try {
    const row = s.page.locator(ROW);
    await row.locator('a.prr-rr-link').first().waitFor();
    assert.deepEqual(await direct(s), []);
    assert.deepEqual(await items(s), ['Run AI review again']);
    assert.doesNotMatch(await row.textContent(), /findings/i);
    for (const width of [1280, 400]) {
      await s.page.setViewportSize({ width, height: 800 });
      const box = await row.boundingBox();
      const button = await s.page.locator(MENU).boundingBox();
      const name = await row.locator('.prr-rr-name').boundingBox();
      assert.ok(Math.abs(button.x + button.width - box.x - box.width) <= 1, 'right edge level with the row at ' + width);
      assert.ok(Math.abs(button.y + button.height / 2 - name.y - name.height / 2) <= 1, 'level with the name at ' + width);
      assert.equal(button.height, 28);
      await L.apart([row.locator('.prr-rr-name'), s.page.locator(MENU), row.locator('.prr-rr-state'), row.locator('.prr-rr-links')], 0);
    }
  } finally { await s.ctx.close(); }
});

test('two buttons leave the name on one line in the sidebar', { skip }, async () => {
  const s = await session('light', (fx: any) => { fx.status.last = { state: 'failed', reason: 'No.', started_at: '2026-12-21T00:00:00Z', log_tail: [] }; });
  try {
    await s.page.locator(MENU).waitFor();
    const name = s.page.locator(ROW + ' .prr-rr-name');
    assert.equal((await name.boundingBox()).height, 20);
    await L.apart([name, s.page.locator(DIRECT), s.page.locator(MENU)], 0);
  } finally { await s.ctx.close(); }
});

test('a poll leaves the open menu open, and focus stays on the link or button it was on', { skip }, async () => {
  const s = await session('light', (fx: any) => { fx.status.review = REVIEW; fx.total = 2; });
  try {
    await s.page.locator(ROW + ' a.prr-rr-link').nth(1).waitFor();
    await s.page.locator(MENU).click();
    await s.set({ review: Object.assign({}, REVIEW, { message: 'A new line.' }) });
    await s.poke();
    await until(s.page, () => /A new line/.test(document.querySelector('[data-prr-row="claude"]')!.textContent));
    assert.equal(await s.page.locator(ROW + ' [role=menuitem]').isVisible(), true, 'still open');
    await s.page.keyboard.press('Escape');
    await s.page.locator(ROW + ' a.prr-rr-link', { hasText: 'Checked' }).focus();
    await s.worker.evaluate(() => { self.__fx.total = 5; });
    await s.page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await s.set({ review: Object.assign({}, REVIEW, { message: 'Another.' }) });
    await s.page.waitForTimeout(2200);
    await s.poke();
    await until(s.page, () => /Another/.test(document.querySelector('[data-prr-row="claude"]')!.textContent));
    assert.equal(await s.page.evaluate(() => document.activeElement!.getAttribute('href')), '/acme/widgets/pull/42/checks#ai-review');
  } finally { await s.ctx.close(); }
});

test('no review command and nothing saved: no row', { skip }, async () => {
  const s = await session('light', (fx: any) => { fx.status.commands = 'missing'; }, { row: false, ai: 'none' });
  try {
    await until(s.page, () => (document.querySelector('[data-prr-row="claude"]') as HTMLElement)?.dataset.prrState === 'not-reviewed');
    assert.equal(await s.page.locator(ROW).isVisible(), false);
  } finally { await s.ctx.close(); }
});

test('a broken commands file: the row says why and opens Preferences', { skip }, async () => {
  const s = await session('light', (fx: any) => { fx.status.commands = 'broken'; });
  try {
    assert.equal(await stateText(s), 'Not reviewed');
    assert.equal((await lines(s))[0], 'The commands file cannot be read');
    assert.deepEqual([await direct(s), await items(s)], [[], ['Open Preferences']]);
  } finally { await s.ctx.close(); }
});

test('never connected: nothing about AI is drawn on the pull request', { skip }, async () => {
  const s = await session('light', (fx: any) => { fx.status.commands = 'none'; }, { ai: 'none', row: false });
  try {
    await until(s.page, () => document.documentElement.dataset.prrReviewersState === 'row');
    await s.page.waitForTimeout(1500);
    assert.equal(await s.page.locator(ROW).isVisible(), false);
    assert.equal(await s.page.locator('.prr-wt-host').count(), 0, 'no walkthrough box');
    assert.doesNotMatch(await s.page.locator('body').innerText(), /AI review|with AI/);
  } finally { await s.ctx.close(); }
});

test('never connected, with a saved review: the row still shows it and offers no AI action', { skip }, async () => {
  const s = await session('light', (fx: any) => { fx.status.review = REVIEW; }, { ai: 'none' });
  try {
    assert.equal(await s.page.locator(ROW).isVisible(), true);
    assert.equal(await stateKey(s), 'reviewed');
    assert.deepEqual([await direct(s), await items(s)], [[], []]);
    assert.doesNotMatch(await s.page.locator(ROW).innerText(), /No AI reviewer|Preferences/);
  } finally { await s.ctx.close(); }
});

test('never connected, with your own review command: the row offers a review', { skip }, async () => {
  const s = await session('light', (fx: any) => { fx.status.commands = 'ok'; }, { ai: 'none', row: false });
  try {
    await s.worker.evaluate(() => chrome.storage.local.set({ 'prr.consent.helperAi': { version: 1 } }));
    await s.poke();
    await until(s.page, () => document.querySelector('[data-prr-row="claude"] button'));
    assert.deepEqual(await direct(s), ['Run AI review']);
  } finally { await s.ctx.close(); }
});

test('connected: the row offers a review', { skip }, async () => {
  const s = await session('light', null, { ai: 'ready' });
  try {
    assert.equal(await s.page.locator(ROW).isVisible(), true);
    assert.deepEqual(await direct(s), ['Run AI review']);
  } finally { await s.ctx.close(); }
});

test('an AI that stopped answering: the review row does not mention it', { skip }, async () => {
  const s = await session('light', null, { ai: 'silent' });
  try {
    assert.equal(await s.page.locator(ROW).isVisible(), true);
    assert.doesNotMatch(await s.page.locator(ROW).innerText(), /not answering/);
    assert.deepEqual(await items(s), []);
  } finally { await s.ctx.close(); }
});

test('the three-dot menu has AI items only once an AI has been connected', { skip }, async () => {
  const A = require('./actions-support.ts');
  for (const [connected, any] of [['none', false], ['ready', true], ['silent', false]]) {
    const ctx = await A.launch({ ai: true, connected, pending: [{ id: 5000001, node_id: 'PRRC_fixture5000001', finding: 'f1' }] });
    try {
      const page = await A.openRows(ctx);
      await page.waitForTimeout(2000);
      await A.openMenu(page);
      assert.equal((await A.items(page)).some((name: string) => /AI/.test(name)), any, connected);
    } finally { await ctx.close(); }
  }
});

test('every state has its own direct button, menu items and links', () => {
  const sandbox = {};
  require('node:vm').runInNewContext(fs.readFileSync(path.join(__dirname, '../../extension/ui/reviewer-state.js'), 'utf8'), { self: sandbox });
  const see = (status: any, more?: any) => {
    const v = (sandbox as any).PRRUI.reviewerState.compute(Object.assign({ status: Object.assign({ ok: true }, status), head: HEAD, pr: { owner: 'acme', repo: 'widgets', pr: '42' }, pending: { count: 2 }, changes: (sha: string) => '/changes/' + sha }, more));
    return JSON.parse(JSON.stringify([v.direct.map((d: any) => d.label), v.menu.map((m: any) => m.label), v.links.map((l: any) => l.text.split(' ')[0])]));
  };
  const old = Object.assign({}, REVIEW, { head_sha: OLD_HEAD, matches_head: false });
  const some = { added: 8, skipped: 0, failed: 6, total: 14 };
  const ended = (state: any, extra?: any) => ({ last: Object.assign({ state, started_at: '2026-12-21T00:00:00Z' }, extra) });
  const links = ['2', 'Checked'];
  const again = 'Run AI review again';
  const lost = 'Copy comments not added';
  assert.deepEqual(see({}), [['Run AI review'], [], []]);
  assert.deepEqual(see({ review: REVIEW, running: { stage: 'x', can_stop: true } }), [['Stop'], [], links]);
  assert.deepEqual(see({ review: REVIEW }, { started: true }), [[], [], links]);
  assert.deepEqual(see({ review: REVIEW }), [[], [again], links]);
  assert.deepEqual(see({ review: REVIEW, comments: some }), [[], [again, lost], links]);
  assert.deepEqual(see({ review: old }), [[], [again], ['See'].concat(links)]);
  assert.deepEqual(see({ review: old, comments: some }, { newCommits: { count: 2 } }), [['Review new commits'], [again, lost], ['See'].concat(links)]);
  assert.deepEqual(see(Object.assign({ review: REVIEW }, ended('failed'))), [['Try again'], ['Copy details'], links]);
  for (const state of ['stopped', 'cancelled', 'unreadable']) assert.deepEqual(see(ended(state)), [['Try again'], [], []], state);
  assert.deepEqual(see(ended('no_review', { answer: 'No.' })), [['Try again'], ['Read the answer', 'Edit prompt'], []]);
  assert.deepEqual(see({ commands: 'none', review: REVIEW }), [[], ['Open Preferences'], links]);
});

test('while a review runs it asks the helper every 5 seconds, and far less with nothing running', { skip }, async () => {
  const s = await session('light', (fx: any) => { fx.status.running = { stage: 'reading the change', stage_key: 'reading', done: null, of: null, started_at: '', elapsed_seconds: 1 }; });
  try {
    const before = (await s.calls('review_status')).length;
    await s.page.waitForTimeout(11500);
    const polls = (await s.calls('review_status')).map((c: any) => c.at).slice(before - 1);
    assert.ok(polls.length >= 3, 'two polls in 11 seconds, got ' + (polls.length - 1));
    polls.slice(1).forEach((t: any, i: any) => assert.ok(inWindow(t - polls[i]), 'a gap of ' + (t - polls[i])));
    await s.set({ running: null });
    await until(s.page, () => (document.querySelector('[data-prr-row="claude"]') as HTMLElement)!.dataset.prrState === 'not-reviewed');
    const idle = (await s.calls('review_status')).length;
    await s.page.waitForTimeout(11500);
    // On a slow machine one question may already be on its way when the count is taken.
    assert.ok((await s.calls('review_status')).length <= idle + 1);
  } finally { await s.ctx.close(); }
});

test('Stop stops the review and the row says it was cancelled', { skip }, async () => {
  const s = await session('light', (fx: any) => { fx.status.running = { stage: 'checking the findings', stage_key: 'checking', done: null, of: null, started_at: '', can_stop: true, elapsed_seconds: 10 }; });
  try {
    assert.equal(await stateText(s), 'Reviewing… checking the findings');
    await s.page.locator(ROW + ' button').click();
    await until(s.page, () => (document.querySelector('[data-prr-row="claude"]') as HTMLElement)!.dataset.prrState === 'cancelled');
    assert.equal(await stateText(s), 'Review cancelled');
    assert.equal(await s.page.locator(ROW + ' button').innerText(), 'Try again');
    assert.equal((await s.calls('cancel_review')).length, 1);
  } finally { await s.ctx.close(); }
});

test('the focus on Stop goes to the button that takes its place', { skip }, async () => {
  const s = await session('light', (fx: any) => { fx.status.running = { stage: 'checking the findings', stage_key: 'checking', done: null, of: null, started_at: '', can_stop: true, elapsed_seconds: 10 }; });
  try {
    await s.page.locator(ROW + ' button').focus();
    await s.page.keyboard.press('Enter');
    await until(s.page, () => (document.querySelector('[data-prr-row="claude"]') as HTMLElement)!.dataset.prrState === 'cancelled');
    const focused = await s.page.evaluate(() => { let at = document.activeElement; while (at!.shadowRoot && at!.shadowRoot.activeElement) at = at!.shadowRoot.activeElement; return at!.textContent.trim(); });
    assert.equal(focused, 'Try again');
  } finally { await s.ctx.close(); }
});

test('a failed review shows the reason, Try again opens the same confirmation, Copy details copies the log', { skip }, async () => {
  const s = await session('light', (fx: any) => {
    fx.status.last = { state: 'failed', reason: 'the session exited with code 1 <img src=x onerror="window.__pwned=1">', started_at: '2026-12-20T10:00:00Z', finished_at: '', log_tail: ['line one', 'line two'] };
  });
  try {
    assert.equal(await stateText(s), 'The review failed');
    assert.match(await s.page.locator(ROW + ' .prr-rr-line').first().innerText(), /^the session exited with code 1 <img/);
    assert.equal(await s.page.locator(ROW + ' img').count(), 0, 'the message is text, not an image');
    assert.equal(await s.page.evaluate(() => window.__pwned), undefined);
    assert.deepEqual([await direct(s), await items(s)], [['Try again'], ['Copy details']]);
    await shoot(s, 'failed', 'light');
    await shoot(s, 'failed', 'dark');
    await choose(s, 'Copy details');
    await s.page.waitForTimeout(200);
    const copied = await s.page.evaluate(() => navigator.clipboard.readText()).catch(() => null);
    if (copied !== null) assert.match(copied, /^The review failed\n.*\nline one\nline two$/s);
    await s.page.locator(ROW + ' button[data-prr-action="retry"]').click();
    await s.page.waitForSelector('[data-prr-confirm="open"]', { state: 'attached' });
    assert.match(await dialogText(s), /^Run an AI review of this pull request\?/);
  } finally { await s.ctx.close(); }
});

test('a finished review shows the verdict pill, its two links and Run AI review again in the menu', { skip }, async () => {
  const s = await session('light', (fx: any) => { fx.status.review = REVIEW; fx.total = 2; });
  try {
    await until(s.page, () => document.querySelector('[data-prr-row="claude"] a.prr-rr-link'));
    assert.equal(await stateText(s), AT + ': AI suggests changes');
    assert.equal(await s.page.locator(ROW + ' .prr-rr-pill').getAttribute('data-tone'), 'neutral');
    const links = s.page.locator(ROW + ' a.prr-rr-link');
    assert.deepEqual(await links.allInnerTexts(), ['2 pending comments', 'Checked 41 conventions']);
    assert.equal(await links.first().getAttribute('href'), '/acme/widgets/pull/42/files');
    assert.equal(await links.nth(1).getAttribute('href'), '/acme/widgets/pull/42/checks#ai-review');
    await shoot(s, 'reviewed', 'light');
    await shoot(s, 'reviewed', 'dark');
    await choose(s, 'Run AI review again');
    await s.page.waitForSelector('[data-prr-confirm="open"]', { state: 'attached' });
    assert.match(await dialogText(s), /Nothing has changed since the last review\./);
  } finally { await s.ctx.close(); }
});

test('the other verdicts use GitHub words and pill colours', { skip }, async () => {
  for (const [decision, text, tone] of [['Approve', AT + ': AI suggests approving', 'neutral'], ['Comment', AT + ': AI left comments', 'neutral']]) {
    const s = await session('light', (fx: any) => { fx.status.review = Object.assign({}, REVIEW, { decision }); });
    try {
      await until(s.page, REVIEWED);
      assert.equal(await stateText(s), text);
      assert.equal(await s.page.locator(ROW + ' .prr-rr-pill').getAttribute('data-tone'), tone);
    } finally { await s.ctx.close(); }
  }
});

test('new commits since the review: the links stay', { skip }, async () => {
  const s = await session('light', (fx: any) => { fx.status.review = Object.assign({}, REVIEW, { head_sha: OLD_HEAD, matches_head: false }); fx.total = 2; }, { html: H.fixture('classic-conversation.html').replace('<div class="js-discussion">', '<div class="js-discussion"><a href="/acme/widgets/pull/42/commits/' + OLD_HEAD + '">Add a total</a>') });
  try {
    await until(s.page, () => (document.querySelector('[data-prr-row="claude"]') as HTMLElement)!.dataset.prrState === 'new-commits');
    assert.match(await stateText(s), /^AI suggested changes at [0-9a-f]{7}$/);
    assert.deepEqual(await lines(s).then((all: any) => all.filter((t: string) => t === 'New commits since then')), ['New commits since then']);
    assert.deepEqual([await direct(s), await items(s)], [[], ['Run AI review again']]);
    assert.deepEqual(await s.page.locator(ROW + ' a.prr-rr-link').allInnerTexts(), ['See what changed', '2 pending comments', 'Checked 41 conventions']);
    assert.equal(await s.page.locator(ROW + ' a.prr-rr-link').first().getAttribute('href'), '/acme/widgets/pull/42/files/' + OLD_HEAD + '..HEAD');
    await shoot(s, 'new-commits', 'light');
  } finally { await s.ctx.close(); }
});

const said = (state: any, reason: any, added: number, skipped: number, failed: number, total: number) => ({ state, reason, added, skipped, failed, total });
const lines = (s: any) => s.page.locator(ROW + ' .prr-rr-line').allInnerTexts();

// what the helper says about adding, the state line, the grey lines, the pull request's state
const AT = 'Reviewed commit ' + HEAD.slice(0, 7);
const RESULTS = [
  ['refused', said('partial', 'GitHub refused these comments', 8, 0, 6, 14), '8 of 14 comments were added', 'GitHub refused these comments'],
  ['all-there', said('done', null, 0, 9, 0, 0), AT + ': AI suggests changes', '']
];

test('refused comments are counted, and their place and full text can be copied', { skip }, async () => {
  const [name, comments, text, grey] = RESULTS[0];
  const s = await session('light', (fx: any) => {
    fx.status.review = REVIEW;
    fx.status.comments = comments;
    fx.findings = [{ id: 'f1', path: 'a.ts', line: 1, body: 'Added one.' }, { id: 'f2', path: 'b.ts', line: 2, body: 'Refused one.\n\n<!-- pr-review:1 -->', not_added: true }];
  });
  try {
    await until(s.page, () => (document.querySelector('[data-prr-row="claude"]') as HTMLElement)!.dataset.prrState === 'result');
    assert.equal(await stateText(s), text, name);
    assert.ok((await lines(s)).includes(grey), name);
    assert.deepEqual(await items(s), ['Run AI review again', 'Copy comments not added']);
    await choose(s, 'Copy comments not added');
    await until(s.page, () => /Copied 1 comment/.test(document.querySelector('[data-prr-row="claude"]')!.textContent));
    assert.equal(await s.page.evaluate(() => navigator.clipboard.readText()), 'b.ts:2\nRefused one.');
    assert.equal(await s.page.locator(ROW + ' [role=status]').textContent(), 'Copied 1 comment', 'said to a screen reader');
    await shoot(s, 'result-' + name, 'light');
    await s.set({ review: Object.assign({}, REVIEW, { head_sha: OLD_HEAD, matches_head: false }) });
    await s.poke();
    await until(s.page, () => (document.querySelector('[data-prr-row="claude"]') as HTMLElement)!.dataset.prrState === 'new-commits');
    assert.equal((await lines(s))[0], text, 'still said after new commits');
  } finally { await s.ctx.close(); }
});

test('nothing new to add says so from the skipped count, and no findings says No problems found', { skip }, async () => {
  const cases = [
    [said('done', null, 0, 9, 0, 0), 2, 'No new comments. All 9 were already here'],
    [null, 0, 'No problems found']
  ];
  for (const [comments, findings, grey] of cases) {
    const s = await session('light', (fx: any) => { fx.status.review = Object.assign({}, REVIEW, { findings }); fx.status.comments = comments; });
    try {
      await until(s.page, () => document.querySelectorAll('[data-prr-row="claude"] .prr-rr-line').length > 0);
      assert.equal(await stateText(s), comments ? AT : AT + ': AI suggests changes');
      assert.equal((await lines(s))[0], grey);
    } finally { await s.ctx.close(); }
  }
});

test('the review message, a stopped run and an unreadable file are drawn as written', { skip }, async () => {
  const s = await session('light', (fx: any) => {
    fx.status.review = Object.assign({}, REVIEW, { message: 'Looked at `two` files.' });
    fx.status.unreadable = [{ file: 'old.json', reason: 'findings is missing' }];
  });
  try {
    await until(s.page, () => document.querySelectorAll('[data-prr-row="claude"] .prr-rr-line').length > 1);
    assert.deepEqual(await lines(s), ['Looked at `two` files.', 'old.json: findings is missing']);
    await s.set({ unreadable: [], last: { state: 'stopped', headline: 'Stopped', reason: 'You closed the reviewer', started_at: '', finished_at: '2026-12-20T11:00:00Z' } });
    await s.poke();
    await until(s.page, () => (document.querySelector('[data-prr-row="claude"]') as HTMLElement)!.dataset.prrState === 'stopped');
    assert.equal(await stateText(s), 'Stopped');
    assert.deepEqual(await lines(s), ['You closed the reviewer']);
    assert.deepEqual([await direct(s), await items(s)], [['Try again'], []]);
  } finally { await s.ctx.close(); }
});

test('after the extension is updated the row asks for the page to be reloaded', { skip }, async () => {
  const s = await session('light', (fx: any) => { fx.down = 'host-error'; });
  try {
    await s.worker.evaluate(() => { chrome.runtime.sendNativeMessage = (((n: any, m: any, cb: any) => cb({ v: 2, ok: false, state: 'host-error', detail: 'The extension was reloaded. Reload this page.' }) as any) as any); });
    await s.poke();
    await until(s.page, () => /finish the update/.test(document.querySelector('[data-prr-row="claude"]')!.textContent));
    assert.equal(await stateText(s), 'Reload this page to finish the update.');
  } finally { await s.ctx.close(); }
});

test('the helper says nothing about adding: nothing about it is shown, and the extension asks to add nothing', { skip }, async () => {
  const s = await session('light', (fx: any) => { fx.status.review = REVIEW; fx.total = 20; });
  try {
    await until(s.page, () => document.querySelector('[data-prr-row="claude"] a.prr-rr-link'));
    assert.equal(await stateKey(s), 'reviewed');
    assert.deepEqual(await lines(s), []);
    assert.equal((await s.page.locator(ROW + ' a.prr-rr-link').allInnerTexts())[0], '20 pending comments');
    const ops = (await s.all()).map((c: any) => c.op);
    assert.deepEqual(ops.filter((op: string) => /add|delete/.test(op)), []);
    await shoot(s, 'pending', 'light');
  } finally { await s.ctx.close(); }
});

test('comments that cannot be read say so with Try again, which reads them without the cache', { skip }, async () => {
  for (const theme of ['light', 'dark']) {
    const s = await session(theme, (fx: any) => { fx.status.review = REVIEW; fx.unread = 'github'; });
    try {
      await until(s.page, () => document.querySelector('[data-prr-action="reread"]'));
      assert.match((await lines(s))[0], /^Could not read your comments from GitHub/);
      assert.equal(await s.page.locator(ROW + ' a.prr-rr-link', { hasText: 'pending' }).count(), 0, 'no number');
      await shoot(s, 'unread', theme);
      await s.worker.evaluate(() => { self.__fx.unread = ''; self.__fx.total = 3; });
      const before = (await s.calls('pending_comments')).length;
      await s.page.locator(ROW + ' button[data-prr-action="reread"]').click();
      await until(s.page, () => !document.querySelector('[data-prr-action="reread"]'));
      assert.equal((await s.page.locator(ROW + ' a.prr-rr-link').allInnerTexts())[0], '3 pending comments');
      assert.ok((await s.calls('pending_comments')).slice(before).some((c: any) => c.fields.fresh === true), 'Try again reads without the cache');
    } finally { await s.ctx.close(); }
  }
});

test('no line at zero, and tab focus and a change in the page\'s pending comments read GitHub again', { skip }, async () => {
  const s = await session('light', (fx: any) => { fx.status.review = REVIEW; }, { html: H.fixture('real-conversation.html') });
  try {
    await s.page.waitForTimeout(2300);
    assert.equal(await s.page.locator(ROW + ' a.prr-rr-link', { hasText: 'pending' }).count(), 0);
    await s.worker.evaluate(() => { self.__fx.total = 1; });
    const reads = (await s.calls('pending_comments')).length;
    await s.page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('focus')); });
    await s.page.waitForTimeout(300);
    assert.equal((await s.calls('pending_comments')).length, reads + 1, 'two events, one read');
    await until(s.page, () => /1 pending comment/.test(document.querySelector('[data-prr-row="claude"]')!.textContent));
    await s.worker.evaluate(() => { self.__fx.total = 0; });
    const before = (await s.calls('pending_comments')).length;
    await s.page.evaluate(() => document.querySelectorAll('.is-pending, .js-pending-review-comment').forEach((n) => n.remove()));
    await until(s.page, () => !/pending comment/.test(document.querySelector('[data-prr-row="claude"]')!.textContent));
    assert.ok((await s.calls('pending_comments')).length > before);
  } finally { await s.ctx.close(); }
});

test('merged, closed and the reviewer\'s own pull request are allowed and labelled', { skip }, async () => {
  const cases = [
    [{ state: 'MERGED' }, ['Merged, so an AI review adds no comments'], /This pull request is merged\. The AI review adds no comments\. The Checks tab shows what it checked\./],
    [{ state: 'CLOSED' }, ['Closed, so an AI review adds no comments'], /This pull request is closed\. The AI review adds no comments\./],
    [{ own: true, author: 'secretperson' }, ['This is your pull request'], /This is your pull request\. GitHub lets you submit only as Comment\./]
  ];
  for (const [info, notes, dialog] of cases) {
    const s = await session('light', (fx: any) => { Object.assign(fx.info, info); });
    try {
      await until(s.page, () => document.querySelectorAll('[data-prr-row="claude"] .prr-rr-line').length > 0);
      assert.deepEqual(await s.page.locator(ROW + ' .prr-rr-line').allInnerTexts(), notes);
      assert.equal(await s.page.locator(ROW + ' button').innerText(), 'Run AI review', 'the same control');
      if ((info as any).state === 'MERGED') { await shoot(s, 'merged', 'light'); await shoot(s, 'merged', 'dark'); }
      await openDialog(s);
      assert.match(await dialogText(s), dialog);
    } finally { await s.ctx.close(); }
  }
});

test('gh signed in as someone else than the page: a note says so and no review starts from here', { skip }, async () => {
  const s = await session('light', (fx: any) => { fx.info.login = 'otherperson'; });
  try {
    await until(s.page, () => /gh is signed in as otherperson/.test(document.querySelector('[data-prr-row="claude"]')!.textContent));
    assert.equal(await stateText(s), 'Not reviewed');
    assert.equal(await s.page.locator(ROW + ' button').count(), 0);
    await shoot(s, 'login-mismatch', 'light');
    await shoot(s, 'login-mismatch', 'dark');
  } finally { await s.ctx.close(); }
});

test('no helper and no AI connected: no row asking for ./install', { skip }, async () => {
  const s = await session('light', (fx: any) => { fx.down = 'host-missing'; }, { row: false, ai: 'none' });
  try {
    await until(s.page, () => (document.querySelector('[data-prr-row="claude"]') as HTMLElement)!.dataset.prrState === 'no-helper');
    assert.equal(await s.page.locator(ROW).isVisible(), false);
  } finally { await s.ctx.close(); }
});

test('signed out: no row and nothing asked of the helper', { skip }, async () => {
  const html = H.fixture('classic-conversation.html').replace('<meta name="user-login" content="secretperson">', '');
  const s = await session('light', null, { html, row: false });
  try {
    assert.equal(await s.page.evaluate(() => document.documentElement.dataset.prrReviewersState), 'signed-out');
    assert.equal(await s.page.locator(ROW).count(), 0);
    assert.equal((await s.calls('review_status')).length, 0);
  } finally { await s.ctx.close(); }
});

test('no Reviewers section: nothing is added and the page says no-anchor', { skip }, async () => {
  const html = H.fixture('classic-conversation.html').replace('>Reviewers<', '>People<');
  const s = await session('light', null, { html, row: false });
  try {
    assert.equal(await s.page.evaluate(() => document.documentElement.dataset.prrReviewersState), 'no-anchor');
    assert.match(await s.page.evaluate(() => document.documentElement.dataset.prrReviewersDetail), /\d+ /);
    assert.equal(await s.page.locator(ROW).count(), 0);
    assert.equal(await s.page.locator('.prr-rr-host').count(), 0);
  } finally { await s.ctx.close(); }
});

test('GitHub redrawing the sidebar does not lose the row or its polling', { skip }, async () => {
  const s = await session('light', (fx: any) => { fx.status.running = { stage: 'writing the comments', stage_key: 'writing', done: null, of: null, started_at: '', elapsed_seconds: 5 }; });
  try {
    await s.page.evaluate(() => document.querySelector('.prr-rr-host')!.remove());
    await until(s.page, () => document.querySelectorAll('[data-prr-row="claude"]').length === 1);
    assert.equal(await stateText(s), 'Reviewing… writing the comments');
    await s.page.evaluate(() => { const side = document.getElementById('partial-discussion-sidebar'); side!.replaceWith(side!.cloneNode(true)); });
    await until(s.page, () => document.querySelectorAll('#partial-discussion-sidebar [data-prr-row="claude"]').length === 1);
    assert.equal(await s.page.locator(ROW).count(), 1);
  } finally { await s.ctx.close(); }
});


test('after 10 minutes without an update the row says Still running, offers Stop and stops nothing by itself', { skip }, async () => {
  const s = await session('light', (fx: any) => { fx.status.running = { stage: 'reading the change', stage_key: 'reading', done: null, of: null, started_at: '2026-12-20T10:00:00Z', can_stop: true, elapsed_seconds: 900, quiet_seconds: 601 }; });
  try {
    assert.equal(await stateText(s), 'Still running');
    assert.match(await s.page.locator(ROW).innerText(), /Last update at \d\d:\d\d/);
    assert.equal(await s.page.locator(ROW + ' button').innerText(), 'Stop');
    assert.equal((await s.calls('cancel_review')).length, 0);
  } finally { await s.ctx.close(); }
});

const ENDED = { started_at: '2026-12-20T09:00:00Z', finished_at: '2026-12-20T10:30:00Z', log_tail: [] };

test('a failed review shows the headline and grey line it was given, with Try again', { skip }, async () => {
  const s = await session('light', (fx: any) => { fx.status.last = Object.assign({ state: 'failed', headline: 'Stopped after 45 minutes', reason: 'Nothing was added' }, ENDED); });
  try {
    assert.equal(await stateText(s), 'Stopped after 45 minutes');
    assert.match(await s.page.locator(ROW).innerText(), /Nothing was added/);
    assert.equal(await s.page.locator(ROW + ' button').first().innerText(), 'Try again');
  } finally { await s.ctx.close(); }
});

test('a partial review says which check did not run', { skip }, async () => {
  const s = await session('light', (fx: any) => {
    fx.status.review = REVIEW;
    fx.status.comments = { state: 'done', reason: null, added: 2, skipped: 0, failed: 0, total: 2 };
    fx.status.last = Object.assign({ state: 'partial', headline: 'Reviewed, but Security did not run', reason: 'It took too long' }, ENDED);
  });
  try {
    assert.equal(await stateText(s), 'Reviewed, but Security did not run');
    assert.match(await s.page.locator(ROW).innerText(), /It took too long/);
    assert.deepEqual([await direct(s), await items(s)], [['Try again'], ['Run AI review again']]);
  } finally { await s.ctx.close(); }
});

test('pictures of the row and its menu', { skip: skip || (SHOTS ? false : 'set PRR_SHOTS to take screenshots') }, async () => {
  const comments = { added: 8, skipped: 0, failed: 6, total: 14 };
  const cases = [
    ['new-commits', (fx: any) => { fx.status.review = Object.assign({}, REVIEW, { head_sha: OLD_HEAD, matches_head: false, rules: 224 }); fx.status.comments = comments; fx.total = 20; }],
    ['failed', (fx: any) => { fx.status.last = { state: 'failed', headline: 'Stopped after 45 minutes', reason: 'Nothing was added', started_at: '2026-12-21T00:00:00Z', log_tail: [] }; }],
    ['none', null]
  ];
  for (const theme of ['light', 'dark']) {
    for (const [name, shape] of cases) {
      const s = await session(theme, shape, { html: H.fixture('real-conversation.html') });
      try {
        await s.page.evaluate((t: string) => document.documentElement.setAttribute('data-color-mode', t), theme);
        for (const width of [1280, 400]) {
          await s.page.setViewportSize({ width, height: 700 });
          await s.page.waitForTimeout(600);
          await s.page.locator('.prr-rr-host').scrollIntoViewIfNeeded();
          const box = await s.page.locator(ROW).boundingBox();
          const menu = s.page.locator(MENU);
          const open = await menu.count() ? await menu.click().then(() => true) : false;
          fs.mkdirSync(SHOTS, { recursive: true });
          await s.page.screenshot({ path: path.join(SHOTS, name + '-' + theme + '-' + width + '.png'), clip: { x: Math.max(0, box.x - 16), y: Math.max(0, box.y - 16), width: Math.min(box.width + 32, width - Math.max(0, box.x - 16)), height: box.height + 130 } });
          if (open) await s.page.keyboard.press('Escape');
        }
      } finally { await s.ctx.close(); }
    }
  }
});
