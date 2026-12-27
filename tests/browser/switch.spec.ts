// The on/off switch: the toolbar popup, the badge, and every surface on a GitHub page leaving and coming back with no reload.
// Chrome loads the extension folder itself here, so the popup under test is popup/popup.html as it ships, and a stand-in answers for the helper.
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
const POPUP = 'chrome-extension://' + ID + '/popup/popup.html';
const PR = 'https://github.com/acme/widgets/pull/42';
const HEAD = 'c'.repeat(40);
const JOB = 'https://github.com/acme/widgets/actions/runs/';
const OFF_WORDS = 'Better Code Review is off.';

const fixture = () => ({
  head: HEAD,
  coverage: [{ path: 'yarn.lock', chunk: 1, read: false, conventions: [], reason_not_read: 'Lockfile, generated' }],
  features: [{ key: 'detailed_walkthrough', value: true }],
  part: { checks: [{ name: 'Bug check', state: 'clean', note: '', titles: [] }], conventions: { state: 'none' } },
  parts: {
    walkthrough: {
      story: 'The tab switch event is now counted once per switch.', reading: [{ path: 'src/track.ts', title: '`track`', text: 'Sends the event.', advice: '' }], chapters: [], head_sha: HEAD,
      files: [{ path: 'src/file-2.ts', role: 'Logic', note: '' }, { path: 'src/file-3.ts', role: 'Tests', note: '' }]
    }
  },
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
const badge = (s: any) => s.worker.evaluate(() => chrome.action.getBadgeText({}));
const badgeIs = (s: any, text: string) => s.worker.evaluate(async (want: string) => { while ((await chrome.action.getBadgeText({})) !== want) await new Promise((r) => setTimeout(r, 20)); }, text);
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

async function openPopup(s: any) {
  const popup = await s.ctx.newPage();
  await popup.addInitScript(() => { chrome.runtime.sendNativeMessage = ((() => {}) as any); });
  await popup.goto(POPUP);
  return popup;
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

const rgb = (text: any) => text.match(/[\d.]+/g).slice(0, 3).map(Number);
function luminance(text: any) {
  const [r, g, b] = rgb(text).map((v: number) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
const colours = (popup: import('playwright').Page) => popup.evaluate(() => {
  const of = (selector: string) => getComputedStyle(document.querySelector(selector)!);
  return { page: of('html').backgroundColor, label: of('#switch-label').color, status: of('#status').color,
    button: of('#preferences').color, buttonFace: of('#preferences').backgroundColor,
    track: of('.prrui-switch-track').backgroundColor, edge: of('.prrui-switch-track').borderTopColor, knob: of('.prrui-switch-knob').backgroundColor };
});

// What each surface has on the page once it is drawn: selector -> how many, read with every state attribute it needs
const drawn = (want: any) => Object.entries(want.states).every(([name, value]) => document.documentElement.dataset[name] === value)
  ? Object.entries(want.counts).every(([selector, n]) => document.querySelectorAll(selector).length === n) : false;

test('the popup holds one switch with a name and a state, pressed with Space and Enter, and the badge follows it', { skip }, async () => {
  const s = await session();
  try {
    const popup = await openPopup(s);
    const control = (popup as any).getByRole('switch', { name: 'Better Code Review', exact: true });
    assert.equal(await (popup as any).getByRole('switch').count(), 1, 'one switch');
    assert.equal(await control.count(), 1, 'named by its visible label');
    assert.equal(await (popup as any).locator('#switch-label').isVisible(), true);
    assert.equal(await control.getAttribute('aria-checked'), 'true', 'on by default');
    assert.equal(await (popup as any).locator('#status').innerText(), '', 'on needs no words');
    assert.equal(await (popup as any).getByText(/Build /).count(), 0);
    assert.equal(await stored(s), undefined, 'nothing is stored until the switch is used');
    assert.equal(await badge(s), '');

    await (popup as any).keyboard.press('Tab');
    assert.equal(await (popup as any).evaluate(() => document.activeElement!.id), 'switch', 'the switch is the first stop');
    const ring = await control.evaluate((n: any) => ({ style: getComputedStyle(n).outlineStyle, width: getComputedStyle(n).outlineWidth }));
    assert.deepEqual(ring, { style: 'solid', width: '2px' }, 'a visible focus ring');

    await (popup as any).keyboard.press('Space');
    assert.equal(await control.getAttribute('aria-checked'), 'false');
    assert.equal(await (popup as any).locator('#status').innerText(), OFF_WORDS);
    assert.equal(await (popup as any).locator('#status').getAttribute('role'), 'status');
    await badgeIs(s, 'OFF');
    assert.deepEqual(Object.keys(await s.worker.evaluate(() => chrome.storage.local.get(null))).filter((k) => !k.startsWith('prr.ai') && !k.startsWith('prr.consent')), ['prr.enabled'], 'one key');

    await (popup as any).keyboard.press('Enter');
    assert.equal(await control.getAttribute('aria-checked'), 'true');
    assert.equal(await (popup as any).locator('#status').innerText(), '');
    await badgeIs(s, '');
    assert.equal(await stored(s), true);

    await control.click();
    assert.equal(await control.getAttribute('aria-checked'), 'false', 'a click moves it too');
    await badgeIs(s, 'OFF');
    await setSwitch(s, true);
    await until(popup, () => document.getElementById('switch')!.getAttribute('aria-checked') === 'true');
    assert.equal(await (popup as any).locator('#status').innerText(), '', 'a change made elsewhere shows in an open popup');
  } finally { await s.ctx.close(); }
});

// the popup's own messages to the helper: replies by op, or none at all, or left to Chrome, which has no helper here
async function popupWith(s: any, replies: any) {
  const popup = await s.ctx.newPage();
  if (replies !== undefined && replies !== 'absent') {
    await popup.addInitScript((answers: any) => { chrome.runtime.sendNativeMessage = (((name: any, msg: any, cb: any) => { if (answers) setTimeout(() => cb(answers[msg.op]), 5); }) as any); }, replies);
  }
  // Chrome's own answer for a helper that is not there, given here because this folder has no permission until someone connects
  if (replies === 'absent') {
    await popup.addInitScript(() => {
      chrome.runtime.sendNativeMessage = (((name: any, msg: any, cb: any) => {
        Object.defineProperty(chrome.runtime, 'lastError', { configurable: true, value: { message: 'Specified native messaging host not found.' } });
        cb();
      }) as any);
    });
  }
  await popup.goto(POPUP);
  return popup;
}
const answers = (hello?: any, github?: import('playwright').Page) => ({ hello: Object.assign({ v: 2, ok: true, commands: 'ok', tools: {} }, hello), github_signed_in: Object.assign({ v: 2, ok: true, signed_in: true }, github) });

test('the popup says only what has to be put right, and draws without waiting for the helper', { skip }, async () => {
  const s = await session();
  try {
    const silent = await popupWith(s, null);
    await (silent as any).waitForTimeout(300);
    assert.equal(await (silent as any).locator('#problem').isVisible(), false);
    const fine = await popupWith(s, answers());
    await (fine as any).waitForTimeout(300);
    assert.equal(await (fine as any).locator('#problem').isVisible(), false);
    assert.deepEqual((await (fine as any).locator('main').innerText()).split(/\n+/), ['Better Code Review', 'On', 'Open side panel', await (fine as any).locator('#shortcut').innerText(), 'Preferences', 'Give feedback', 'Report a bug']);
    const absent = await popupWith(s, 'absent');
    await (absent as any).waitForTimeout(300);
    assert.equal(await (absent as any).locator('#problem').isVisible(), false, 'no helper is not a problem');
    assert.equal(await (absent as any).locator('#actions').isVisible(), true);
    const cases = [
      [answers({ v: 1 }), 'The extension and its helper are different versions. To update, run git pull and ./install in the Better Code Review folder, then reload the GitHub page. How to update', true],
      [answers({}, { signed_in: false } as any), 'GitHub is not signed in on this computer. Run gh auth login in a terminal, then reload the GitHub page. Open Preferences', true]
    ];
    for (const [replies, words, buttons] of cases) {
      const popup = await popupWith(s, replies);
      await (popup as any).locator('#problem').waitFor();
      assert.equal(await (popup as any).locator('#helper').innerText(), words);
      assert.equal(await (popup as any).locator('#open-panel').isVisible(), buttons, words);
      assert.equal(await (popup as any).getByRole('link', { name: 'Preferences', exact: true }).or((popup as any).getByRole('button', { name: 'Preferences', exact: true })).isVisible(), true, 'Preferences always stays');
      assert.equal(await (popup as any).evaluate(() => document.body.scrollWidth <= 300), true);
      if (process.env.PRR_SHOTS) await (popup as any).locator('main').screenshot({ path: process.env.PRR_SHOTS + '/popup-state-' + cases.findIndex((c) => c[1] === words) + '.png' });
    }
  } finally { await s.ctx.close(); }
});

test('the popup links to Your AI only while none is connected, and never nags', { skip }, async () => {
  const s = await session();
  try {
    await H.connectAi(s.ctx, 'none');
    const before = await popupWith(s, answers({ commands: 'missing' }));
    await (before as any).waitForTimeout(300);
    assert.equal(await (before as any).locator('#problem').isVisible(), false);
    assert.equal(await (before as any).getByRole('link', { name: 'Connect your AI (optional)' }).getAttribute('href'), '../options/options.html#ai');
    await (before as any).getByRole('button', { name: 'Dismiss Connect your AI' }).click();
    assert.equal(await (before as any).locator('#your-ai').isVisible(), false);
    const again = await popupWith(s, answers());
    await (again as any).waitForTimeout(300);
    assert.equal(await (again as any).locator('#your-ai').isVisible(), false);
    await H.connectAi(s.ctx);
    const after = await popupWith(s, answers());
    await (after as any).waitForTimeout(300);
    assert.equal(await (after as any).locator('#your-ai').isVisible(), false);
  } finally { await s.ctx.close(); }
});

test('the popup opens already off when the switch was left off', { skip }, async () => {
  const s = await session();
  try {
    await setSwitch(s, false);
    const popup = await openPopup(s);
    await until(popup, () => document.getElementById('switch')!.getAttribute('aria-checked') === 'false');
    assert.equal(await (popup as any).locator('#status').innerText(), OFF_WORDS);
    assert.equal(await badge(s), 'OFF');
  } finally { await s.ctx.close(); }
});

for (const scheme of ['light', 'dark']) {
  test('the popup reads in ' + scheme + ', on and off', { skip }, async () => {
    const s = await session(scheme);
    try {
      const popup = await openPopup(s);
      await (popup as any).addStyleTag({ content: '.prrui-switch-track, .prrui-switch-knob { transition: none !important; }' });
      for (const state of ['on', 'off']) {
        if (state === 'off') await (popup as any).locator('#switch').click();
        const c = await colours(popup);
        const said = scheme + ' ' + state + ' ' + JSON.stringify(c);
        for (const text of ['label', 'status']) assert.ok(contrast((c as any)[text], c.page) >= 4.5, text + ' text: ' + said);
        assert.ok(contrast(c.button, c.buttonFace) >= 4.5, 'the Preferences button text: ' + said);
        assert.ok(contrast(c.track, c.page) >= 3, 'the track stands out from the popup: ' + said);
        assert.ok(contrast(c.knob, c.track) >= 3, 'the knob stands out from the track: ' + said);
        // GitHub's colours: its success green when on (#1f883d light, #238636 dark), grey when off, a white knob both ways
        const green = scheme === 'dark' ? 'rgb(35, 134, 54)' : 'rgb(31, 136, 61)';
        assert.equal(c.track, state === 'on' ? green : 'rgb(110, 118, 129)', 'the track colour: ' + said);
        assert.equal(c.knob, 'rgb(255, 255, 255)', 'the knob is white: ' + said);
      }
      const places = await (popup as any).evaluate(() => ['on', 'off'].map((state) => {
        document.getElementById('switch')!.setAttribute('aria-checked', String(state === 'on'));
        return Math.round(document.querySelector('.prrui-switch-knob')!.getBoundingClientRect().left - document.getElementById('switch')!.getBoundingClientRect().left);
      }));
      assert.ok(places[0] - places[1] >= 14, 'the knob sits right when on, left when off, so the state does not rest on colour: ' + places);
      const size = await (popup as any).locator('#switch').boundingBox();
      assert.ok(Math.min(size.width, size.height) >= 24, 'a target of 24px or more');
      // the small pill: a 32 by 16 track with fully round ends and a round knob, inside the 24px target
      const shape = await (popup as any).evaluate(() => {
        const track = document.querySelector('.prrui-switch-track'), knob = document.querySelector('.prrui-switch-knob');
        const box = (n: any) => { const r = n.getBoundingClientRect(); return [r.width, r.height]; };
        return { track: box(track), radius: parseFloat(getComputedStyle(track!).borderTopLeftRadius), knob: box(knob), knobRadius: getComputedStyle(knob!).borderTopLeftRadius };
      });
      assert.deepEqual(shape.track, [32, 16], 'the small track');
      assert.ok(shape.radius >= shape.track[1] / 2, 'a pill, not a box: ' + shape.radius);
      assert.deepEqual([shape.knob, shape.knobRadius], [[12, 12], '50%'], 'a round knob');
      assert.ok(size.width <= 32 && size.height <= 24, 'small: ' + JSON.stringify(size));
      assert.equal(await (popup as any).evaluate(() => document.body.scrollWidth <= 300), true, 'fits the popup width');
    } finally { await s.ctx.close(); }
  });
}

test('the shortcut opens the side panel, and closes one that is open', { skip }, async () => {
  const s = await session();
  try {
    const press = (tab: number, withClose: boolean) => s.worker.evaluate(({ id, close }: { id: number; close: boolean }) => {
      const got: unknown[] = [];
      const panels = chrome.sidePanel as any;
      panels.open = (o: unknown) => { got.push(['open', o]); return Promise.resolve(); };
      panels.close = close ? (o: unknown) => { got.push(['close', o]); return Promise.resolve(); } : undefined;
      (self as any).panelShortcut({ id, windowId: 1 });
      return got;
    }, { id: tab, close: withClose });
    const panel = async (tab: number) => {
      const page = await s.ctx.newPage();
      await page.goto('chrome-extension://' + ID + '/panel/panel.html?tab=' + tab);
      await page.waitForTimeout(300);
      return page;
    };
    assert.deepEqual(await press(71, true), [['open', { tabId: 71 }]]);
    await panel(71);
    assert.deepEqual(await press(71, true), [['close', { tabId: 71 }]]);
    await panel(72);
    assert.deepEqual(await press(72, false), [['open', { tabId: 72 }]], 'a Chrome with no sidePanel.close leaves it open');
    // closed by hand: the next press opens it again
    await (await panel(73)).close();
    await s.worker.evaluate(() => new Promise((done) => setTimeout(done, 100)));
    assert.deepEqual(await press(73, true), [['open', { tabId: 73 }]]);
  } finally { await s.ctx.close(); }
});

test('the popup has a Preferences button that opens the preferences page, and opens the side panel of its tab', { skip }, async () => {
  const s = await session();
  try {
    const popup = await s.ctx.newPage();
    await popup.addInitScript(() => { chrome.runtime.sendNativeMessage = ((() => {}) as any); });
    await popup.addInitScript(() => { chrome.sidePanel.open = (options) => { window.__opened = options; return new Promise(() => {}); }; });
    await popup.goto(POPUP);
    const own = await s.worker.evaluate(async (url: string) => (await chrome.tabs.query({})).find((t) => String(t.url ?? t.pendingUrl).startsWith(url))!.id, POPUP);
    await popup.waitForTimeout(200);
    await popup.getByRole('button', { name: 'Open side panel' }).click();
    assert.deepEqual(await popup.evaluate(() => window.__opened), { tabId: own });
    const button = popup.getByRole('button', { name: 'Preferences', exact: true });
    assert.equal(await button.count(), 1);
    assert.equal(await popup.getByRole('link', { name: 'Preferences' }).count(), 0, 'a button, not a link');
    assert.doesNotMatch(await popup.locator('body').innerText(), /Options/, 'nothing is called Options');
    // side by side with Open side panel, and the same button
    const [a, b] = [await popup.locator('#open-panel').boundingBox(), await button.boundingBox()];
    assert.equal(a.y, b.y, 'on one line');
    assert.equal(a.height, b.height);
    assert.equal(await button.getAttribute('class'), await popup.locator('#open-panel').getAttribute('class'));
    const opened = s.ctx.waitForEvent('page', { timeout: 10000 });
    await button.click();
    const preferences = await opened;
    await preferences.waitForURL('chrome-extension://' + ID + '/options/options.html');
    assert.equal(await preferences.title(), 'Better Code Review: preferences');
  } finally { await s.ctx.close(); }
});

test('switching off in the popup clears the labels, the menu items and the panel of pending comments, with no helper call; on puts the labels back', { skip }, async () => {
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
    const popup = await openPopup(s);

    await (popup as any).getByRole('switch', { name: 'Better Code Review' }).click();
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
    assert.equal(await badge(s), 'OFF');

    await (popup as any).getByRole('switch', { name: 'Better Code Review' }).click();
    await until(page, () => document.documentElement.dataset.prrState === 'decorated 1 of 1');
    assert.equal(await page.locator('.prr-label-ai').count(), 1);
    assert.equal(await page.evaluate(() => window.__sameDocument), true, 'the page was not reloaded');
    assert.equal(await badge(s), '');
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

test('content/checks.js: off removes the AI review entry with its open pane, on brings both back', { skip }, async () => {
  const s = await session();
  try {
    const url = 'https://github.com/acme/widgets/pull/12/checks';
    const html = H.fixture('checks-page.html').replace('__MODE__', 'light').replace('__COMMIT__', '');
    const page = await s.ctx.newPage();
    await page.route('https://github.com/**', (route: import('playwright').Route) => (route.request().url().split(/[?#]/)[0] === url ? route.fulfill({ contentType: 'text/html', body: html }) : route.abort()));
    await page.goto(url + '#ai-review', { waitUntil: 'domcontentloaded' });
    const selected = { states: { prrChecksState: 'selected' }, counts: { '#prr-checks-pane': 1, '[data-prr-checks="row"]': 1, '[data-prr-hid]': 1 } };
    await until(page, drawn, selected);
    await page.evaluate(() => { document.querySelector('[data-prr-hid]')!.id = 'githubs-own-pane'; });
    assert.equal(await page.locator('#githubs-own-pane').isHidden(), true);
    await setSwitch(s, false);
    await until(page, () => document.documentElement.dataset.prrChecksState === 'idle');
    assert.equal(await page.evaluate(count, '#prr-checks-pane'), 0, 'no pane of ours');
    assert.equal(await page.locator('#githubs-own-pane').isHidden(), false, 'GitHub\'s pane shows again');
    assert.equal(await page.evaluate(count, 'aside div.checks-list-item.selected'), 1, 'GitHub\'s row is the selected one again');
    await setSwitch(s, true);
    await offThenOn(s, page, drawn, selected);
  } finally { await s.ctx.close(); }
});

test('content/check-notes.js: off removes the labels on GitHub\'s check rows, on draws them again', { skip }, async () => {
  const s = await session();
  try {
    const page = await H.open(s.ctx, PR + '/checks', H.fixture('checks-jobs.html').replace('__MODE__', 'light'));
    await until(page, () => document.documentElement.dataset.prrCheckNotesState === 'on');
    const labels = await page.evaluate(count, '[data-prr-check-note]');
    assert.ok(labels > 0, 'labels are drawn');
    await offThenOn(s, page, drawn, { states: { prrCheckNotesState: 'on' }, counts: { '[data-prr-check-note]': labels } });
    await setSwitch(s, false);
    await until(page, () => document.documentElement.dataset.prrCheckNotesState === 'idle');
    assert.equal(await page.evaluate(count, '[data-prr-check-note]'), 0);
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
    const note = panel.locator('#off-note');
    await note.waitFor({ state: 'visible' });
    assert.match(await note.innerText(), /^Better Code Review is off, so nothing is added to GitHub\. This panel still works\./);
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
    await note.waitFor({ state: 'hidden' });
    await options.locator('#off-note').waitFor({ state: 'hidden' });
  } finally { await s.ctx.close(); }
});

test('the toolbar number counts pull requests with comments not submitted, and OFF wins', { skip }, async () => {
  const s = await session();
  try {
    const keep = (items: any) => s.worker.evaluate((value: any) => chrome.storage.local.set(value), items);
    const record = (pr: any, pending: number) => ({ schema: 1, login: 'ada', owner: 'acme', repo: 'widgets', pr, title: '', pending, ids: [], kept: 0, seen: 1 });
    await badgeIs(s, '');
    await keep({ 'prr.login': 'ada', 'prr.seen.ada acme/widgets#1': record('1', 3), 'prr.seen.ada acme/widgets#2': record('2', 1) });
    await badgeIs(s, '2');
    assert.equal(await s.worker.evaluate(() => chrome.action.getTitle({})), 'Better Code Review: 2 pull requests have comments you have not submitted');
    await setSwitch(s, false);
    await badgeIs(s, 'OFF');
    await setSwitch(s, true);
    await badgeIs(s, '2');
    await keep({ 'prr.seen.ada acme/widgets#2': record('2', 0) });
    await badgeIs(s, '1');
    await s.worker.evaluate(() => chrome.storage.local.remove('prr.seen.ada acme/widgets#1'));
    await badgeIs(s, '');
  } finally { await s.ctx.close(); }
});
