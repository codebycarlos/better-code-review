// The on/off switch: the side panel's switch and every surface on a GitHub page leaving and coming back with no reload.
// Chrome loads the extension folder itself here, so the page under test is panel/panel.html as it ships, and a stand-in answers for the helper.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const tmp = require('./tmp.ts');
const H = require('./harness.ts');
const standIn = require('./helper-stand-in.ts');
const V3 = require('./v3-support.ts');
const ROWS = require('./actions-support.ts');

function loadPlaywright() {
  for (const name of [process.env.PRR_PLAYWRIGHT, 'playwright'].filter(Boolean)) { try { return require(name!); } catch (e) { /* next */ } }
  return null;
}
const pw = loadPlaywright();
const chromePath = String(process.env.PRR_CHROME ?? (pw ? pw.chromium.executablePath() : ''));
const skip = H.skip;
const ID = H.extensionId();
const PANEL = 'chrome-extension://' + ID + '/panel/panel.html';
const PR = 'https://github.com/acme/widgets/pull/42';
const HEAD = 'c'.repeat(40);
const JOB = 'https://github.com/acme/widgets/actions/runs/';
const OFF_WORDS = 'Better Code Review is off, so nothing is added to GitHub. This panel still works.';

const fixture = () => ({
  head: HEAD,
  coverage: [{ path: 'yarn.lock', chunk: 1, read: false, conventions: [], reason_not_read: 'Lockfile, generated' }],
  part: { checks: [{ name: 'Bug check', state: 'clean', note: '', titles: [] }], conventions: { state: 'none' } },
  checks: {
    base: 'main', head: HEAD, unavailable: '', cached: false, counts: { total: 2, failed: 2, cancelled: 0, pending: 0, passed: 0, skipped: 0, inherited: 1 },
    checks: [
      { name: 'eslint', workflow: 'Code Linting', state: 'failed', link: JOB + '500/job/5002', inherited: false, note: 'It passed on main in its last build, so this pull request probably broke it.' },
      { name: 'cypress (1)', workflow: 'Cypress Tests', state: 'failed', link: JOB + '600/job/6001', inherited: true, note: 'It also failed on main in its last build, so this pull request probably did not cause it.' }
    ]
  },
  status: {
    running: null, last: null, preset: 'standard', estimate: { percent: null }, limits: { running: 0, max: 3 }, comments: { on_github: 0, unavailable: '' },
    review: { id: 'rev-1', head_sha: HEAD, created_at: '2026-12-20T10:00:00Z', findings: 0, matches_head: true, decision: 'Comment', rules: 3 }
  }
});

// Both run in the service worker: one counts the messages GitHub tabs send it (seen), the stand-in records what reaches the helper (calls)
function countMessages() {
  self.__calls = [];
  self.__seen = 0;
  chrome.runtime.onMessage.addListener((msg, sender) => { if (String(sender.url).startsWith('https://github.com/')) self.__seen += 1; return false; });
}
function countHelper() {
  const real = chrome.runtime.sendNativeMessage.bind(chrome.runtime);
  chrome.runtime.sendNativeMessage = (((name: any, msg: any, cb: any) => { self.__calls.push({ op: msg.op, caller: msg.caller }); return real(name, msg, cb); }) as any);
}

async function session(scheme = 'light') {
  const ctx = await pw.chromium.launchPersistentContext(tmp.mk('prr-profile-'), {
    executablePath: chromePath, headless: false, colorScheme: scheme, viewport: { width: 1100, height: 900 },
    args: ['--headless=new', '--host-resolver-rules=MAP github.com ~NOTFOUND', '--disable-extensions-except=' + H.EXT, '--load-extension=' + H.EXT]
  });
  if (!ctx.serviceWorkers().length) await ctx.waitForEvent('serviceworker', { timeout: 15000 });
  const worker = ctx.serviceWorkers()[0];
  await worker.evaluate(countMessages);
  await worker.evaluate(standIn.install, fixture());
  await H.connectAi(ctx);
  return { ctx, worker };
}

const setSwitch = (s: any, on: boolean) => s.worker.evaluate((value: any) => chrome.storage.local.set({ 'prr.enabled': value }), on);
const stored = (s: any) => s.worker.evaluate(async () => (await chrome.storage.local.get('prr.enabled'))['prr.enabled']);
const asked = (s: any) => s.worker.evaluate(() => ({ seen: self.__seen, helper: self.__calls.filter((c: any) => c.caller === 'github').length }));
const until = (page: import('playwright').Page, fn: any, arg?: any) => page.waitForFunction(fn, arg, { timeout: 10000 });
const pageState = (page: import('playwright').Page) => page.evaluate(() => document.documentElement.dataset.prrState);
const count = (selector: any) => document.querySelectorAll(selector).length;

// Every element on the page that this extension added or marked: a prr- class, a prr- id or a data-prr- attribute
function ours() {
  const out: string[] = [];
  document.querySelectorAll('head *, body, body *').forEach((node) => {
    const cls = node.getAttribute('class') ?? '';
    const marks = Array.from(node.attributes).map((a) => a.name).filter((n) => n.startsWith('data-prr-'));
    const named = /(^|\s)prr-/.test(cls) ? true : node.id.startsWith('prr-');
    const found = named ? true : marks.length > 0;
    if (found) out.push([node.tagName.toLowerCase(), node.id, cls, marks.join(' ')].join('|'));
  });
  return out;
}
const NONE_OF_OURS = '(' + ours + ')().length === 0';

async function openPanel(s: any) {
  const panel = await s.ctx.newPage();
  await panel.addInitScript(() => { chrome.runtime.sendNativeMessage = ((() => {}) as any); });
  await panel.setViewportSize({ width: 300, height: 600 });
  await panel.goto(PANEL);
  return panel;
}

// Off: everything of ours leaves the page and nothing is asked, even when GitHub redraws. On: `drawn` holds again, with no reload
async function offThenOn(s: any, page: import('playwright').Page, drawn: any, arg: any) {
  await until(page, drawn, arg);
  await page.evaluate(() => { window.__sameDocument = true; });
  await setSwitch(s, false);
  await until(page, () => document.documentElement.dataset.prrState === 'off');
  await until(page, NONE_OF_OURS).catch(() => {});
  assert.deepEqual(await page.evaluate(ours), [], 'everything of ours left the page');
  const before = await asked(s);
  await page.evaluate(() => { document.body.appendChild(document.createElement('div')).className = 'late-content'; });
  await page.waitForTimeout(700);
  assert.deepEqual(await page.evaluate(ours), [], 'nothing of ours is drawn with the switch off');
  assert.equal(await page.evaluate(() => document.documentElement.dataset.prrDetail), 'switched off from the toolbar icon');
  assert.deepEqual(await asked(s), before, 'a GitHub tab asks nothing with the switch off');
  await setSwitch(s, true);
  await until(page, drawn, arg);
  await until(page, () => document.documentElement.dataset.prrState !== 'off');
  assert.equal(await page.evaluate(() => window.__sameDocument), true, 'the page was not reloaded');
}

// Evaluates an expression where the content scripts live on a GitHub tab
async function inContentWorld(page: import('playwright').Page, expression: string) {
  const cdp = await page.context().newCDPSession(page);
  const worlds: any = [];
  cdp.on('Runtime.executionContextCreated', (e) => worlds.push(e.context));
  await cdp.send('Runtime.enable');
  const world = worlds.find((c: any) => String(c.origin).startsWith('chrome-extension://' + ID));
  assert.ok(world, 'the content scripts have a world on the page: ' + JSON.stringify(worlds.map((c: any) => [c.origin, c.name])));
  const got = await cdp.send('Runtime.evaluate', { expression, contextId: world.id, awaitPromise: true, returnByValue: true });
  await cdp.detach();
  return got.result.value;
}

// What each surface has on the page once it is drawn: selector -> how many, read with every state attribute it needs
const drawn = (want: any) => Object.entries(want.states).every(([name, value]) => document.documentElement.dataset[name] === value)
  ? Object.entries(want.counts).every(([selector, n]) => document.querySelectorAll(selector).length === n) : false;

test('the panel holds one switch with a name and a state, pressed with Space and Enter', { skip }, async () => {
  const s = await session();
  try {
    const panel = await openPanel(s);
    const control = (panel as any).getByRole('switch', { name: 'Better Code Review', exact: true });
    await control.waitFor();
    assert.equal(await (panel as any).getByRole('switch').count(), 1, 'one switch');
    assert.equal(await control.count(), 1, 'named by its visible label');
    assert.equal(await (panel as any).locator('#switch-label').isVisible(), true);
    assert.equal(await control.getAttribute('aria-checked'), 'true', 'on by default');
    assert.equal(await (panel as any).locator('#status').innerText(), '', 'on needs no words');
    assert.equal(await (panel as any).getByText(/Build /).count(), 0);
    assert.equal(await stored(s), undefined, 'nothing is stored until the switch is used');

    await (panel as any).keyboard.press('Tab');
    assert.equal(await (panel as any).evaluate(() => document.activeElement!.id), 'preferences', 'then Preferences');
    await (panel as any).keyboard.press('Tab');
    assert.equal(await (panel as any).evaluate(() => document.activeElement!.id), 'switch', 'the switch is next');
    const ring = await control.evaluate((n: any) => ({ style: getComputedStyle(n).outlineStyle, width: getComputedStyle(n).outlineWidth }));
    assert.deepEqual(ring, { style: 'solid', width: '2px' }, 'a visible focus ring');

    await (panel as any).keyboard.press('Space');
    assert.equal(await control.getAttribute('aria-checked'), 'false');
    assert.equal(await (panel as any).locator('#status').innerText(), OFF_WORDS);
    assert.equal(await (panel as any).locator('#status').getAttribute('role'), 'status');
    assert.deepEqual(Object.keys(await s.worker.evaluate(() => chrome.storage.local.get(null))).filter((k) => !k.startsWith('prr.ai') && !k.startsWith('prr.consent')), ['prr.enabled'], 'one key');

    await (panel as any).keyboard.press('Enter');
    assert.equal(await control.getAttribute('aria-checked'), 'true');
    assert.equal(await (panel as any).locator('#status').innerText(), '');
    assert.equal(await stored(s), true);

    await control.click();
    assert.equal(await control.getAttribute('aria-checked'), 'false', 'a click moves it too');
    await setSwitch(s, true);
    await until(panel, () => document.getElementById('switch')!.getAttribute('aria-checked') === 'true');
    assert.equal(await (panel as any).locator('#status').innerText(), '', 'a change made elsewhere shows in an open panel');
  } finally { await s.ctx.close(); }
});

test('the panel opens already off when the switch was left off', { skip }, async () => {
  const s = await session();
  try {
    await setSwitch(s, false);
    const panel = await openPanel(s);
    await until(panel, () => document.getElementById('switch')!.getAttribute('aria-checked') === 'false');
    assert.equal(await (panel as any).locator('#status').innerText(), OFF_WORDS);
  } finally { await s.ctx.close(); }
});

test('switching off in the panel clears the labels, the menu items and the panel of pending comments, with no helper call; on puts the labels back', { skip }, async () => {
  const ctx = await ROWS.launch({ pending: [{ id: 5000001, node_id: 'PRRC_fixture5000001', finding: 'f1' }] });
  try {
    const s = { ctx, worker: ctx.serviceWorkers()[0] };
    await s.worker.evaluate(countMessages);
    await s.worker.evaluate(countHelper);
    const page = await ROWS.openRows(ctx);
    assert.equal(await pageState(page), 'decorated 1 of 1');
    assert.equal(await page.locator('.prr-label-ai').count(), 1);
    await ROWS.choose(page, 'Add private note');
    await page.getByRole('textbox', { name: 'Private note' }).waitFor();
    await ROWS.openMenu(page);
    assert.deepEqual(await ROWS.items(page), ['Improve with AI', 'Ask AI about this comment', 'Add private note', 'Open in editor'], 'a note is open under the comment and the menu is open with our items in it');
    await page.evaluate(() => { window.__sameDocument = true; });
    const panel = await openPanel(s);

    await (panel as any).getByRole('switch', { name: 'Better Code Review' }).click();
    await until(page, () => document.documentElement.dataset.prrState === 'off');
    await until(page, NONE_OF_OURS).catch(() => {});
    assert.deepEqual(await page.evaluate(ours), []);
    const before = await asked(s);
    await page.evaluate(() => { document.body.appendChild(document.createElement('div')).className = 'late-content'; });
    await page.waitForTimeout(700);
    assert.deepEqual(await page.evaluate(ours), []);
    assert.deepEqual(await asked(s), before, 'no message leaves the tab, so the helper is not called');
    assert.equal(await page.locator('.js-comment-body').first().innerText(), 'Check the result before using it.', 'GitHub\'s comment is untouched');
    assert.deepEqual(await page.locator('details[open] > details-menu > *').evaluateAll((list: any) => list.map((n: any) => n.textContent.trim())), ['Edit', 'Delete'], 'the open menu is GitHub\'s again');
    await page.locator('summary.timeline-comment-action').press('Enter');
    await page.locator('summary.timeline-comment-action').press('Enter');
    await page.waitForTimeout(300);
    assert.deepEqual(await page.evaluate(ours), [], 'opening the menu again adds nothing while the switch is off');

    await (panel as any).getByRole('switch', { name: 'Better Code Review' }).click();
    await until(page, () => document.documentElement.dataset.prrState === 'decorated 1 of 1');
    assert.equal(await page.locator('.prr-label-ai').count(), 1);
    assert.equal(await page.evaluate(() => window.__sameDocument), true, 'the page was not reloaded');
  } finally { await ctx.close(); }
});

test('a tab opened with the switch off draws nothing, asks nothing, then draws once it is switched on', { skip }, async () => {
  const s = await session();
  try {
    await setSwitch(s, false);
    const page = await H.open(s.ctx, PR, V3.conversationWith([{ dom: 'r101', text: 'Please rename 101' }]));
    await until(page, () => document.documentElement.dataset.prrState === 'off');
    await page.waitForTimeout(500);
    assert.deepEqual(await page.evaluate(ours), []);
    assert.deepEqual(await asked(s), { seen: 0, helper: 0 });
    assert.equal(await inContentWorld(page, 'self.PRR.isOff()'), true);
    const refused = await inContentWorld(page, 'chrome.runtime.sendMessage({ v: 2, type: "row.op", op: "settings", fields: {} })');
    assert.deepEqual([refused.ok, refused.state], [false, 'not-allowed'], 'the service worker refuses a tab that asks anyway');
    assert.equal((await asked(s)).helper, 0, 'the helper is not called');

    await setSwitch(s, true);
    const shown = { states: {}, counts: { '.prr-rr-host': 1 } };
    await until(page, drawn, shown);
    await offThenOn(s, page, drawn, shown);
  } finally { await s.ctx.close(); }
});

test('the side panel plus the preferences page say the switch is off, both keep working', { skip }, async () => {
  const s = await session();
  try {
    await H.open(s.ctx, PR, H.fixture('classic-conversation.html'));
    await setSwitch(s, false);
    const tabId = await s.worker.evaluate(async () => (await chrome.tabs.query({ url: 'https://github.com/*' }))[0].id);
    const panel = await s.ctx.newPage();
    await panel.goto('chrome-extension://' + ID + '/panel/panel.html?tab=' + tabId);
    const note = panel.locator('#status');
    await until(panel, (words: string) => document.getElementById('status')!.textContent === words, OFF_WORDS);
    assert.equal(await note.getAttribute('role'), 'status');
    // nothing unfinished is not drawn, and the Inbox works with the switch off: here GitHub cannot be reached
    await until(panel, () => document.querySelector('.prrv-note')!.textContent.startsWith('Could not reach GitHub.'));
    assert.equal(await panel.locator('#reviews .prrv-row, #reviews h2:visible').count(), 0);

    const options = await s.ctx.newPage();
    await options.goto('chrome-extension://' + ID + '/options/options.html');
    await options.locator('#off-note').waitFor({ state: 'visible' });
    assert.match(await options.locator('#off-note').innerText(), /^Better Code Review is off, so nothing is added to GitHub\. These preferences still save\./);
    assert.equal(await options.locator('#recheck').isEnabled(), true);

    await setSwitch(s, true);
    await until(panel, () => document.getElementById('status')!.textContent === '');
    await options.locator('#off-note').waitFor({ state: 'hidden' });
  } finally { await s.ctx.close(); }
});
