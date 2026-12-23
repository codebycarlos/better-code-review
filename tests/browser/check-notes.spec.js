// Specs for the labels on GitHub's own rows of the Checks tab, run against a stand-in helper. Nothing here can bill: no claude, no gh, no git, no GitHub.
// PRR_PLAYWRIGHT and PRR_CHROME choose the packages, PRR_SHOTS a folder for screenshots.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const tmp = require('./tmp.js');
const { execSync } = require('node:child_process');
const H = require('./harness');

function loadPlaywright() {
  const tries = [process.env.PRR_PLAYWRIGHT, 'playwright'];
  try { tries.push(path.join(execSync('npm root -g', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(), 'playwright')); } catch (e) { /* no npm */ }
  for (const t of tries.filter(Boolean)) { try { return require(t); } catch (e) { /* next */ } }
  return null;
}
const pw = loadPlaywright();
const chromePath = String(process.env.PRR_CHROME ?? (pw ? pw.chromium.executablePath() : ''));
const SHOTS = String(process.env.PRR_SHOTS ?? '');
const skip = H.skip;
const URL = 'https://github.com/acme/widgets/pull/42/checks';
const JOB = 'https://github.com/acme/widgets/actions/runs/';
const NOTE = '[data-prr-check-note]';

const CHECKS = () => ({
  base: 'main', head: 'c'.repeat(40), unavailable: '', cached: false,
  counts: { total: 6, failed: 3, cancelled: 0, pending: 0, passed: 3, skipped: 0, inherited: 2 },
  checks: [
    { name: 'eslint', workflow: 'Code Linting', state: 'failed', link: JOB + '500/job/5002', inherited: false, note: 'It passed on main in its last build, so this pull request probably broke it.' },
    { name: 'cypress (1)', workflow: 'Cypress Tests', state: 'failed', link: JOB + '600/job/6001', inherited: true, note: 'It also failed on main in its last build, so this pull request probably did not cause it.' },
    { name: 'cypress (2)', workflow: 'Cypress Tests', state: 'failed', link: JOB + '600/job/6002', inherited: true, note: 'It also failed on main in its last build, so this pull request probably did not cause it.' },
    { name: 'cypress (3)', workflow: 'Cypress Tests', state: 'passed', link: JOB + '600/job/6003', inherited: null, note: '' },
    { name: 'prettier', workflow: 'Code Linting', state: 'passed', link: JOB + '500/job/5001', inherited: null, note: '' },
    { name: 'build', workflow: 'Build', state: 'passed', link: JOB + '700/job/7001', inherited: null, note: '' }
  ]
});

function installStub(fx) {
  self.__fx = fx;
  self.__calls = [];
  chrome.runtime.sendNativeMessage = (_name, msg, cb) => {
    const f = self.__fx;
    self.__calls.push(msg.op);
    const ok = (extra) => Object.assign({ v: 2, ok: true }, JSON.parse(JSON.stringify(extra)));
    let reply;
    if (msg.op === 'pr_checks') reply = f.down ? { v: 2, ok: false, state: 'host-error', detail: 'gh is not signed in' } : ok(f.checks);
    else if (msg.op === 'list_reviews') reply = ok({ reviews: [], pick: '' });
    else reply = { v: 2, ok: false, state: 'bad-op', detail: msg.op };
    setTimeout(() => cb(reply), 5);
  };
}

async function session(scheme, shape, html) {
  const profile = tmp.mk('prr-profile-');
  const ext = H.copyExtension();
  const ctx = await pw.chromium.launchPersistentContext(profile, {
    executablePath: chromePath, headless: false, colorScheme: scheme, viewport: { width: 1100, height: 800 },
    args: ['--headless=new', '--disable-extensions-except=' + ext, '--load-extension=' + ext]
  });
  if (!ctx.serviceWorkers().length) await ctx.waitForEvent('serviceworker', { timeout: 15000 });
  const worker = ctx.serviceWorkers()[0];
  const fx = { switchedOff: false, checks: CHECKS(), down: false };
  if (shape) shape(fx);
  await worker.evaluate(installStub, fx);
  if (fx.switchedOff) await worker.evaluate(() => chrome.storage.local.set({ 'prr.enabled': false }));
  const page = await H.open(ctx, URL, html ?? H.fixture('checks-jobs.html').replace('__MODE__', scheme));
  await page.waitForFunction(() => !['loading', undefined].includes(document.documentElement.dataset.prrCheckNotesState), null, { timeout: 10000 });
  return { ctx, worker, page };
}
const state = (s) => s.page.evaluate(() => document.documentElement.dataset.prrCheckNotesState);
const rowOf = (s, job) => s.page.locator('a[href*="/job/' + job + '"]').locator('xpath=..');

test('a failed check is labelled beside GitHub\'s own row, and the workflow says so while folded', { skip }, async () => {
  const s = await session('light');
  try {
    assert.equal(await state(s), 'on');
    assert.equal(await s.page.evaluate(() => document.documentElement.dataset.prrCheckNotesCount), '3');
    assert.match(await rowOf(s, '5002').innerText(), /^eslint\s*Passes on the base branch$/);
    assert.equal(await rowOf(s, '6001').locator(NOTE).textContent(), 'Also failing on the base branch');
    const looks = (job) => rowOf(s, job).locator(NOTE).evaluate((n) => { const c = getComputedStyle(n); return [c.color, c.borderTopWidth, c.backgroundColor]; });
    assert.deepEqual(await looks('6001'), await looks('5002'), 'plain grey text, the same for both facts');
    assert.deepEqual((await looks('5002')).slice(1), ['0px', 'rgba(0, 0, 0, 0)']);
    assert.match(await rowOf(s, '6001').locator(NOTE).getAttribute('aria-description'), /also failed on main/);
    assert.equal(await rowOf(s, '6003').locator(NOTE).count(), 0, 'a passing check gets no label');
    assert.equal(await rowOf(s, '5001').locator(NOTE).count(), 0);
    assert.equal(await s.page.locator('#sidebar_check_suite_902 > summary ' + NOTE).innerText(), 'All 2 failed checks also fail on main');
    assert.equal(await s.page.locator('#sidebar_check_suite_902 > summary ' + NOTE).isVisible(), true, 'the line shows while the box is folded');
    assert.equal(await s.page.locator('#sidebar_check_suite_901 > summary ' + NOTE).innerText(), 'The failed check passes on main');
    assert.equal(await s.page.locator('#sidebar_check_suite_903 ' + NOTE).count(), 0, 'a workflow with no failed check is left alone');
    if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await s.page.screenshot({ path: path.join(SHOTS, 'check-notes-light.png') }); }
  } finally { await s.ctx.close(); }
});

test('nothing of GitHub\'s is copied or changed: no link, no list, the rows keep their links', { skip }, async () => {
  const s = await session('dark');
  try {
    const before = H.fixture('checks-jobs.html').match(/<a /g).length;
    assert.equal(await s.page.locator('a').count(), before, 'no link is added');
    assert.equal(await s.page.locator(NOTE + ' a, ' + NOTE + ' ul, ' + NOTE + ' li').count(), 0);
    assert.equal(await s.page.locator('a[href*="/job/"]').count(), 6);
    assert.equal(await s.page.locator('a[href*="/job/6001"]').textContent(), 'cypress (1)');
    if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await s.page.screenshot({ path: path.join(SHOTS, 'check-notes-dark.png') }); }
  } finally { await s.ctx.close(); }
});

test('GitHub redrawing a row gets its label back, once', { skip }, async () => {
  const s = await session('light');
  try {
    await s.page.evaluate(() => {
      const box = document.getElementById('check_suite_902');
      const copy = box.cloneNode(true);
      copy.querySelectorAll('[data-prr-check-note]').forEach((n) => n.remove());
      box.replaceWith(copy);
    });
    await s.page.waitForFunction(() => document.querySelectorAll('#check_suite_902 [data-prr-check-note="job"]').length === 2, null, { timeout: 10000 });
    await s.page.waitForTimeout(400);
    assert.equal(await s.page.locator(NOTE + '[data-prr-check-note="job"]').count(), 3);
    assert.equal(await s.page.locator('#sidebar_check_suite_902 > summary ' + NOTE).count(), 1);
    const calls = await s.worker.evaluate(() => self.__calls.filter((op) => op === 'pr_checks').length);
    assert.equal(calls, 1, 'a redraw does not ask the helper again within the minute');
  } finally { await s.ctx.close(); }
});

test('the switch off, a helper that cannot read gh, and a page with no job rows all add nothing', { skip }, async () => {
  const off = await session('light', (fx) => { fx.switchedOff = true; });
  try {
    assert.equal(await state(off), 'idle');
    assert.equal(await off.page.locator(NOTE).count(), 0);
    assert.equal(await off.worker.evaluate(() => self.__calls.includes('pr_checks')), false, 'the helper is not asked for the checks');
  } finally { await off.ctx.close(); }
  const down = await session('light', (fx) => { fx.down = true; });
  try {
    assert.equal(await state(down), 'message');
    assert.equal(await down.page.locator(NOTE).count(), 0);
  } finally { await down.ctx.close(); }
  const bare = await session('light', null, H.fixture('classic-checks.html'));
  try {
    assert.equal(await state(bare), 'no-anchor');
    assert.equal(await bare.page.locator(NOTE).count(), 0);
    assert.equal(await bare.worker.evaluate(() => self.__calls.includes('pr_checks')), false);
  } finally { await bare.ctx.close(); }
});

test('text from GitHub is drawn as text, never as markup', { skip }, async () => {
  const hostile = '<img src=x onerror="document.title=1">';
  const s = await session('light', (fx) => { fx.checks.base = hostile; fx.checks.checks[1].note = hostile; });
  try {
    assert.equal(await s.page.locator('aside img').count(), 0);
    assert.match(await s.page.locator('#sidebar_check_suite_902 > summary ' + NOTE).innerText(), /<img src=x/);
    assert.notEqual(await s.page.title(), '1');
  } finally { await s.ctx.close(); }
});
