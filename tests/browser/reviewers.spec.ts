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
const SHOTS = String(process.env.PRR_SHOTS ?? '');
const skip = H.skip;
const ROW = '[data-prr-row="claude"]';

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
const MENU = ROW + ' .prr-rr-menu button.prr-button';
async function choose(s: any, label: string) {
  await s.page.locator(MENU).click();
  await s.page.locator(ROW + ' [role=menuitem]', { hasText: label }).click();
}
const until = (page: import('playwright').Page, check: any) => page.waitForFunction(check, null, { timeout: 10000 });
const stateText = (s: any) => s.page.locator(ROW + ' .prr-rr-state').innerText();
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

test('with no AI connected and no review command, the dialog says so and leads to Your AI in Preferences', { skip }, async () => {
  const s = await session('light', (fx: any) => { fx.status.commands = 'none'; }, { ai: 'none' });
  try {
    const connect = async () => {
      await openDialog(s);
      assert.match(await dialogText(s), /need to connect an AI first/);
      await s.page.waitForTimeout(200);
      if (SHOTS) await s.page.screenshot({ path: path.join(SHOTS, 'm1-connect-' + (await s.page.evaluate(() => document.documentElement.dataset.colorMode ?? 'light')) + '.png') });
      await s.page.keyboard.press('Tab');
      await s.page.keyboard.press('Enter');
    };
    const atYourAi = (page: import('playwright').Page) => until(page, () => {
      const heading = document.getElementById('h-ai')!, { top } = heading.getBoundingClientRect();
      return document.activeElement === heading && top >= 0 && top < innerHeight;
    });
    const opened = s.ctx.waitForEvent('page');
    await connect();
    const prefs = await opened;
    await atYourAi(prefs);
    // a Preferences tab that is already open is used again, and goes there from wherever it was
    await prefs.evaluate(() => { (document.activeElement as HTMLElement).blur(); scrollTo(0, 0); });
    await s.page.bringToFront();
    await connect();
    await atYourAi(prefs);
    assert.equal(s.ctx.pages().filter((page: any) => page.url().includes('options.html')).length, 1);
    assert.equal((await s.calls('start_review')).length, 0);
  } finally { await s.ctx.close(); }
});

test('a finished review shows no verdict label, the pending comments link and a Re-run AI review button', { skip }, async () => {
  const s = await session('light', (fx: any) => { fx.status.review = REVIEW; fx.total = 2; });
  try {
    await until(s.page, () => document.querySelector('[data-prr-row="claude"] a.prr-rr-link'));
    assert.equal(await stateText(s), AT);
    assert.equal(await s.page.locator(ROW + ' .prr-rr-pill:visible').count(), 0);
    const links = s.page.locator(ROW + ' a.prr-rr-link');
    assert.deepEqual(await links.allInnerTexts(), ['2 pending comments']);
    assert.equal(await links.first().getAttribute('href'), '/acme/widgets/pull/42/files');
    assert.doesNotMatch(await s.page.locator(ROW).innerText(), /conventions/);
    await shoot(s, 'reviewed', 'light');
    await shoot(s, 'reviewed', 'dark');
    assert.equal(await s.page.locator(MENU).count(), 0, 'nothing else to put in a menu');
    await s.page.getByRole('button', { name: 'Re-run AI review' }).click();
    await s.page.waitForSelector('[data-prr-confirm="open"]', { state: 'attached' });
    assert.match(await dialogText(s), /Nothing has changed since the last review\./);
  } finally { await s.ctx.close(); }
});

// what the helper says about adding, the state line, the grey lines, the pull request's state
const AT = 'Reviewed commit ' + HEAD.slice(0, 7);

test('a merged or closed pull request can be reviewed like an open one', { skip }, async () => {
  for (const state of ['MERGED', 'CLOSED']) {
    const s = await session('light', (fx: any) => { fx.info.state = state; });
    try {
      await until(s.page, () => document.querySelectorAll('[data-prr-row="claude"] button').length > 0);
      assert.deepEqual(await s.page.locator(ROW + ' .prr-rr-line').allInnerTexts(), []);
      await openDialog(s);
      assert.match(await dialogText(s), /added to your pending review/);
    } finally { await s.ctx.close(); }
  }
});
