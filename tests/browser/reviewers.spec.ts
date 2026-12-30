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
    const ok = (extra: any) => Object.assign({ v: 3, ok: true }, extra);
    const bad = (state: string, detail: string) => ({ v: 3, ok: false, state, detail });
    const copy = (value: any) => JSON.parse(JSON.stringify(value));
    let reply;
    if (f.down) reply = bad(f.down, 'down');
    else if (msg.op === 'hello') reply = ok({});
    else if (msg.op === 'review_status') reply = ok(copy(f.status));
    else if (msg.op === 'github_info') reply = ok(copy(f.info));
    else if (msg.op === 'get_review') {
      reply = ok({ review: { id: 'rev-1', key: 'k', head_sha: 'a'.repeat(40), title: 'T' }, verdict: { decision: 'Request changes', counts: {} }, findings: f.findings, next: null, total: f.findings.length, skipped: 0 });
    } else if (msg.op === 'list_reviews') {
      reply = ok({ pick: f.status.review ? 'rev-1' : '', reviews: f.status.review ? [{ id: 'rev-1', owner: 'acme', repo: 'widgets', pr: '42', head_sha: 'a'.repeat(40), created_at: '2026-12-20T10:00:00Z', findings: 2 }] : [] });
    } else if (msg.op === 'pending_comments') reply = ok({ key: 'k', comments: [], others: [], total: f.total ?? 0, unavailable: f.unread ?? '' });
    else reply = bad('bad-op', msg.op);
    setTimeout(() => cb(reply), 5);
  }) as any);
  // the connected AI: it makes one review, which runs until the spec says otherwise
  chrome.runtime.connectNative = (() => {
    const heard: any[] = [];
    return {
      onMessage: { addListener: (one: any) => heard.push(one) }, onDisconnect: { addListener() {} }, disconnect() {},
      postMessage({ job, input }: any) {
        const f = self.__fx;
        self.__calls.push({ op: job, at: Date.now(), fields: input });
        if (job === 'review') f.made = [{ version: 1, id: 'made-1', pr: input.pr.url, head_sha: 'a'.repeat(40), created_at: new Date().toISOString().slice(0, 19) + 'Z', state: 'running', findings: null, message: null, progress: null, since_sha: null, summary: null, verdict: null, checks: null, conventions: null, files: null, ticket: null, updated_at: null, details: null }];
        const output = ({ hello: { name: 'Test agent', version: '1', problem: null }, review: { id: 'made-1' }, reviews: { reviews: f.made ?? [] }, stop: {} } as any)[job];
        setTimeout(() => heard.forEach((one) => one({ interface: 2, ok: true, output })), 5);
      }
    } as any;
  }) as any;
}
const REVIEW = { id: 'rev-1', head_sha: HEAD, created_at: new Date(Date.now() - 3 * 86400000).toISOString(), findings: 2, matches_head: true, decision: 'Request changes', rules: 41 };
const base = () => ({
  status: { running: null, last: null, review: null },
  info: { login: 'secretperson', state: 'OPEN', author: 'someone', head: HEAD, own: false, unavailable: '' },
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
  const poke = () => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  if (given.row !== false) await page.waitForSelector(ROW + ' .prr-rr-state', { timeout: 10000 });
  return { ctx, worker, page, calls, all, poke };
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

test('a script on the page cannot start a review: only a real click or key does', { skip }, async () => {
  const s = await session('light');
  try {
    await s.page.evaluate(() => (document.querySelector('[data-prr-row="claude"] button') as HTMLElement)!.click());
    await s.page.waitForTimeout(300);
    assert.equal(await s.page.locator('[data-prr-confirm]').count(), 0, 'a script click on Review opens nothing');
    await openDialog(s);
    await s.page.evaluate(() => document.querySelector('[data-prr-confirm]')!.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    assert.equal(await s.page.locator('[data-prr-confirm]').count(), 1, 'a script cannot reach the buttons in the closed shadow root');
    assert.equal((await s.calls('review')).length, 0);
  } finally { await s.ctx.close(); }
});

test('confirming starts one review for this pull request, shows the stage and offers Stop', { skip }, async () => {
  const s = await session('light');
  try {
    await openDialog(s);
    await s.page.keyboard.press('Tab');
    await s.page.keyboard.press('Enter');
    await until(s.page, () => (document.querySelector('[data-prr-row="claude"]') as HTMLElement)!.dataset.prrState === 'reviewing');
    const started = await s.calls('review');
    assert.equal(started.length, 1);
    assert.deepEqual(started[0].fields.pr, { url: PR_URL, head_sha: null }, 'the address only: no folder');
    assert.match(await stateText(s), /^Reviewing…/);
    await s.worker.evaluate(() => { self.__fx.made[0].progress = { done: 2, total: 5 }; });
    await s.poke();
    await until(s.page, () => document.querySelector('[data-prr-row="claude"] .prr-rr-state')!.textContent.includes('2 of 5'));
    assert.equal(await stateText(s), 'Reviewing… 2 of 5');
    assert.equal(await s.page.locator(ROW + ' button').innerText(), 'Stop');
    assert.equal(await s.page.locator(ROW + ' button').getAttribute('aria-label'), 'Stop the review');
    await shoot(s, 'reviewing', 'light');
    await shoot(s, 'reviewing', 'dark');
  } finally { await s.ctx.close(); }
});

test('a finished review shows no verdict label, the pending comments link and a Re-run agent review button', { skip }, async () => {
  const s = await session('light', (fx: any) => { fx.status.review = REVIEW; fx.total = 2; });
  try {
    await until(s.page, () => document.querySelector('[data-prr-row="claude"] a.prr-rr-link'));
    assert.equal(await stateText(s), AT);
    assert.equal(await s.page.locator(ROW + ' .prr-rr-pill:visible').count(), 0);
    const links = s.page.locator(ROW + ' a.prr-rr-link');
    assert.deepEqual(await links.allInnerTexts(), ['aaaaaaa', '2 pending comments']);
    assert.equal(await links.last().getAttribute('href'), '/acme/widgets/pull/42/files');
    assert.doesNotMatch(await s.page.locator(ROW).innerText(), /conventions/);
    await shoot(s, 'reviewed', 'light');
    await shoot(s, 'reviewed', 'dark');
    assert.equal(await s.page.locator(MENU).count(), 0, 'nothing else to put in a menu');
    await s.page.getByRole('button', { name: 'Re-run agent review' }).click();
    await s.page.waitForSelector('[data-prr-confirm="open"]', { state: 'attached' });
    assert.match(await dialogText(s), /Nothing has changed since the last review\./);
  } finally { await s.ctx.close(); }
});

// what the helper says about adding, the state line, the grey lines, the pull request's state
const AT = 'Reviewed 3 days ago · ' + HEAD.slice(0, 7);
