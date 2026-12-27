// Accessibility of every extension surface in light, dark and phone width: axe plus keyboard checks.
// Environment: PRR_PLAYWRIGHT, PRR_CHROME, PRR_AXE (the path of axe.min.js; default: the extension's node_modules/axe-core).
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const tmp = require('./tmp.ts');
const { execFileSync, execSync } = require('node:child_process');
const H = require('./harness.ts');
const standIn = require('./helper-stand-in.ts');

const DEFAULT_AXE = path.join(__dirname, '..', '..', 'extension', 'node_modules', 'axe-core', 'axe.min.js');
const AXE = String(process.env.PRR_AXE ?? DEFAULT_AXE);
const noAxe = fs.existsSync(AXE) ? '' : 'axe-core is not installed (set PRR_AXE to its axe.min.js)';
const skip = H.skip ? H.skip : (noAxe ? noAxe : false);
const AXE_SOURCE = skip ? '' : fs.readFileSync(AXE, 'utf8');
const RULES = ['wcag2a', 'wcag2aa', 'wcag22aa', 'best-practice'];
const PR_URL = 'https://github.com/acme/widgets/pull/42';
const CHECKS_URL = 'https://github.com/acme/widgets/pull/12/checks';
const HEAD = 'c'.repeat(40);
const THEMES = [['light', { width: 1000, height: 900 }], ['dark', { width: 1000, height: 900 }], ['light', { width: 375, height: 800 }]];
const label = (scheme: string, size: any) => scheme + (size.width < 500 ? ' phone' : '');
const CONTROLS = 'button, a[href], input, select, textarea, summary';

// ---------- shared helpers ----------

// serious and critical violations inside the named scopes; a selector that matches nothing is left out, and one has to match
async function violations(page: import('playwright').Page, scopes: any, exclude = []) {
  const found = [];
  for (const sel of scopes) if (await page.locator(sel).count()) found.push(sel);
  assert.ok(found.length, 'none of ' + scopes.join(', ') + ' is on the page');
  const result = await page.evaluate(([include, rules, skip]: any) => window.axe.run({ include: include.map((s: any) => [s]), exclude: skip.map((s: any) => [s]) }, { runOnly: rules }), [found, RULES, exclude]);
  const weighty = result.violations.filter((v: any) => ['serious', 'critical'].includes(v.impact));
  return weighty.map((v: any) => v.id + ' (' + v.impact + '): ' + v.nodes.slice(0, 3).map((n: any) => n.target.join(' ') + ' ' + n.html.slice(0, 80) + ' ' + (n.any[0] ? n.any[0].message : '')).join(' | '));
}

// GitHub's own styles are absent here: this sets the theme attribute and colours GitHub would
async function theme(page: import('playwright').Page, scheme: string) {
  await page.evaluate((mode: any) => {
    document.documentElement.setAttribute('data-color-mode', mode);
    const style = document.getElementById('a11y-theme') ?? document.head.appendChild(Object.assign(document.createElement('style'), { id: 'a11y-theme' }));
    const tokens = ':root{--bgColor-default:#0d1117;--bgColor-muted:#151b23;--fgColor-default:#f0f6fc;--fgColor-muted:#9198a1;--borderColor-default:#3d444d;--bgColor-neutral-muted:#656c7633;--bgColor-attention-muted:#bb800926;--button-default-bgColor-rest:#212830;--button-default-bgColor-hover:#262c36;--button-default-borderColor-rest:#3d444d;--button-default-bgColor-selected:#262c36;--button-default-bgColor-active:#2a313c;--borderColor-muted:#3d444db3;--fgColor-attention:#d29922;--fgColor-danger:#f85149;--fgColor-accent:#4493f8;--fgColor-success:#3fb950;--fgColor-severe:#f0883e;--borderColor-attention-emphasis:#9e6a03;--borderColor-danger-emphasis:#da3633;--focus-outlineColor:#1f6feb}';
    style.textContent = (mode === 'dark' ? tokens : '') + 'body{background:' + (mode === 'dark' ? '#0d1117' : '#fff') + ' !important;color:' + (mode === 'dark' ? '#f0f6fc' : '#1f2328') + '}';
  }, scheme);
  await page.waitForTimeout(150);
}

// focus ring and focusability of every control in a scope; a key press first puts the page in keyboard mode, which :focus-visible needs
async function focusRing(page: import('playwright').Page, scope: any) {
  await page.keyboard.press('Shift');
  return page.evaluate(([sel, picks]: any) => {
    const out: any[] = [];
    const all: any[] = [];
    const walk = (root: any) => root.querySelectorAll(picks + ', [tabindex]').forEach((n: any) => { all.push(n); });
    document.querySelectorAll(sel).forEach((r) => { walk(r); if (r.shadowRoot) walk(r.shadowRoot); });
    // a closed card folds what it holds, its own inner cards' summaries too
    const folded = (n: any) => {
      for (let d = n.closest('details'); d; d = d.parentElement.closest('details')) if (!d.open) if (!d.querySelector(':scope > summary')?.contains(n)) return true;
      return false;
    };
    const shown = all.filter((n) => !n.disabled).filter((n) => n.tabIndex >= 0).filter((n) => n.getClientRects().length > 0).filter((n) => !folded(n));
    shown.forEach((n) => {
      n.focus();
      const s = getComputedStyle(n);
      const drawn = s.outlineStyle !== 'none' ? parseFloat(s.outlineWidth) > 0 : false;
      const ring = drawn ? true : s.boxShadow !== 'none';
      const held = n.getRootNode().activeElement ?? document.activeElement;
      const text = (n.textContent || n.getAttribute('aria-label') || n.id || '').trim().slice(0, 30);
      if (!ring) out.push('no focus ring: ' + n.tagName + ' ' + text);
      if (held !== n) out.push('cannot take focus: ' + n.tagName + ' ' + text);
    });
    return { checked: all.length, shown: shown.length, problems: out };
  }, [scope, CONTROLS]);
}

// every control in a scope has an accessible name
async function names(page: import('playwright').Page, scope: any) {
  return page.evaluate(([sel, picks]: any) => {
    const out: any[] = [];
    document.querySelectorAll(sel).forEach((r) => {
      const list = Array.from(r.querySelectorAll(picks));
      if (r.shadowRoot) list.push(...r.shadowRoot.querySelectorAll(picks));
      list.forEach((n) => {
        const own = ((n as any).getAttribute('aria-label') || (n as any).textContent || (n as any).getAttribute('title') || '').trim();
        const first = (n as any).labels?.[0];
        const byLabel = first ? first.textContent.trim() : '';
        const by = (n as any).getAttribute('aria-labelledby');
        const ref = by ? by.split(' ').map((id: any) => (document.getElementById(id) || {}).textContent || '').join('').trim() : '';
        const named = own || byLabel || ref;
        if (!named) out.push((n as any).tagName + '#' + (n as any).id + '.' + (n as any).className);
      });
    });
    return out;
  }, [scope, CONTROLS]);
}

// ---------- the stand-in helper for the conversation page and the side panel ----------

const PART = {
  story: 'The tab switch event is now counted once per switch. `track` sends it.',
  reading: [{ path: 'src/track.ts', title: '`track`', text: '`track` sends the event.', advice: '' }, { path: 'src/tab.ts', title: 'Tab', text: 'Calls it on each switch.', advice: 'skim' }],
  chapters: [{ kind: 'commit', title: 'feat: count tab switches', text: 'Adds the counter.', sha: 'ccccccc', files: ['src/track.ts'] }],
  detailed: { changes: [], criteria: [{ text: 'Counts each switch once', status: 'Met', reason: '' }, { text: 'Sends the tab name', status: 'Not found', reason: 'No call passes it.' }] },
  changes: [{ what: 'Tab switch count', before: 'Counted on load.', after: 'Counted once per switch.' }],
  surprises: [{ text: '`track` also runs on a reload.', path: 'src/file-2.ts', line: 12 }],
  untested: ['src/file-3.ts'],
  declined: [{ subject: 'Event names', reason: 'Owned by the analytics team.', category: 'scope' }],
  unplaced: [{ id: 'u1', tier: 'fix', headline: 'The ticket asks for a dashboard link.' }],
  files: [{ path: 'src/file-2.ts', role: 'Logic', note: 'Sends the event.' }, { path: 'src/file-3.ts', role: 'Logic', note: '' }, { path: 'src/file-4.ts', role: 'Tests', note: '' }],
  head_sha: HEAD
};

const CHECKS = {
  base: 'main', head: HEAD, unavailable: '', cached: false, counts: { total: 3, failed: 2, cancelled: 0, pending: 0, passed: 1, skipped: 0, inherited: 1 },
  checks: [
    { name: 'eslint', workflow: 'Code Linting', state: 'failed', link: 'https://github.com/acme/widgets/actions/runs/500/job/5002', inherited: false, note: 'Passes on main.' },
    { name: 'cypress (1)', workflow: 'Cypress Tests', state: 'failed', link: 'https://github.com/acme/widgets/actions/runs/600/job/6001', inherited: true, note: 'Also fails on main.' },
    { name: 'build', workflow: 'Build', state: 'passed', link: 'https://github.com/acme/widgets/actions/runs/700/job/7001', inherited: null, note: '' }
  ]
};
function fixture() {
  const findings = [];
  for (let i = 1; i <= 6; i++) {
    const tier = i <= 2 ? 'blocks' : i <= 4 ? 'fix' : 'nitpick';
    findings.push({ id: 'f' + i, rank: i, path: 'src/file' + i + '.ts', line: 10 + i, start_line: null, side: 'RIGHT', tier, severity: tier === 'blocks' ? 'High' : '',
      headline: 'Headline ' + i, body: i === 3 ? 'Use a const.\n\n```suggestion\nconst answer = 42;\n```' : 'Body ' + i, quote: '', convention: '' });
  }
  const cards = ['turn', 'waiting', 'done'].map((group, i) => ({ owner: 'acme', repo: 'widgets', pr: 42 + i, title: 'Add the widget cache', own: i === 0, group, headline: '2 pending comments', detail: 'Not submitted yet', at: '' }));
  const pending = findings.slice(0, 3).map((x, i) => ({ finding: x.id, comment_id: 1000 + i, comment_node_id: 'N' + i, path: x.path, line: x.line }));
  return { head: HEAD, findings, cards, pending, part: PART, checks: CHECKS };
}

async function launchWith(scheme: string) {
  const ctx = await H.launch(scheme);
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'https://github.com' }).catch(() => {});
  return ctx;
}

// ---------- the Claude row, its dialog and the Walkthrough block ----------

// a saved walkthrough, without which the page has no Walkthrough box
const SAVED = {
  head: HEAD, files: [{ path: 'src/track.ts', status: 'changed', lines: [['@', 1, '@@ -1,3 +1,3 @@'], ['+', 2, 'track(tab);']] }], commits: [{ sha: 'c'.repeat(40), title: 'Count tab switches' }],
  ticket: { state: 'none', title: '', url: '', answer: '', points: [] }, not_read: [],
  answers: [JSON.stringify({ summary: 'Each tab switch is counted once.', changes: [{ title: 'Tab switches are counted', files: [{ path: 'src/track.ts' }], commits: ['ccccccc'] }], points: [], out_of_scope: [] })]
};

async function conversation(scheme: string, size: any, none = false, saved = null) {
  const ctx = await launchWith(scheme);
  const worker = ctx.serviceWorkers()[0];
  await worker.evaluate(standIn.install, Object.assign(fixture(), { none }));
  if (saved) {
    await worker.evaluate((walkthrough: any) => {
      const send = chrome.runtime.sendNativeMessage;
      chrome.runtime.sendNativeMessage = (((name: string, msg: any, cb: any) => ((msg as any).op === 'walkthrough_get'
        ? cb({ v: 2, ok: true, answer_command: 'ok', run: null, walkthrough, stale: false, since: 0 })
        : send(name, msg, cb))) as any);
    }, saved);
  }
  const page = await H.open(ctx, PR_URL, H.fixture('walkthrough-conversation.html'));
  await page.setViewportSize(size);
  await page.waitForSelector('[data-prr-row="claude"] .prr-rr-state', { timeout: 10000 });
  await page.waitForFunction(() => document.documentElement.dataset.prrWalkthroughState, null, { timeout: 10000 });
  await page.waitForTimeout(300);
  await page.addScriptTag({ content: AXE_SOURCE });
  await theme(page, scheme);
  return { ctx, page };
}

for (const [scheme, size] of THEMES) {
  test('Claude row and Walkthrough block: axe and keyboard, ' + label((scheme as any), size), { skip }, async () => {
    const s = await conversation((scheme as any), size, false, (SAVED as any));
    try {
      const { page } = s;
      assert.equal(await page.locator('[data-prr-row="claude"] [role=status]').count(), 1, 'live region on the row');
      await page.locator('.prr-wt-host button').first().focus();
      const scopes = ['[data-prr-row="claude"]', '.prr-wt-host'];
      assert.deepEqual(await names(page, scopes.join(',')), [], 'every control has a name');
      assert.deepEqual(await violations(page, scopes), [], 'axe');
      const ring = await focusRing(page, scopes.join(','));
      assert.deepEqual(ring.problems, [], 'focus rings');
      assert.ok(ring.checked >= 2);
    } finally { await s.ctx.close(); }
  });
}

test('the confirmation dialog traps focus, Escape closes it and focus returns to Review', { skip }, async () => {
  const s = await conversation('light', { width: 1000, height: 900 }, true);
  try {
    const { page } = s;
    await page.locator('[data-prr-row="claude"] button').focus();
    await page.keyboard.press('Enter');
    await page.waitForSelector('[data-prr-confirm="open"]', { state: 'attached' });
    assert.match(await page.locator('[data-prr-confirm]').getAttribute('data-prr-dialog'), /^Run an AI review of this pull request\?/);
    // The dialog's shadow root is closed, so focus inside it shows as its host. A modal dialog lets Tab leave for the browser's
    // own controls, which the page sees as its body: nothing behind the dialog takes focus.
    const inside = () => page.evaluate(() => document.activeElement === document.body || document.activeElement?.hasAttribute('data-prr-confirm') === true);
    assert.equal(await inside(), true, 'focus starts in the dialog');
    for (let i = 0; i < 5; i += 1) { await page.keyboard.press('Tab'); assert.equal(await inside(), true, 'Tab ' + (i + 1) + ' stays inside'); }
    for (let i = 0; i < 3; i += 1) { await page.keyboard.press('Shift+Tab'); assert.equal(await inside(), true, 'Shift+Tab stays inside'); }
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('[data-prr-confirm]').count(), 0, 'Escape closes it');
    assert.equal(await page.evaluate(() => (document.activeElement as any)!.dataset.prrAction), 'review', 'focus returns to its opener');
  } finally { await s.ctx.close(); }
});

// ---------- the Checks entry ----------

function checksHost(profile: any) {
  const home = fs.realpathSync(tmp.mk('prr-a11y-runs-'));
  const runs = path.join(home, '.local', 'share', 'ai-pr-review', 'reviews');
  fs.mkdirSync(runs, { recursive: true });
  const report = JSON.parse(fs.readFileSync(path.join(H.EXT, '..', 'tests', 'fixtures', 'extension', 'review-parts.json'), 'utf8'));
  report.pr = 'https://github.com/acme/widgets/pull/12';
  report.head_sha = '1234567890abcdef1234567890abcdef12345678';
  fs.writeFileSync(path.join(runs, 'fixture-parts.json'), JSON.stringify(report));
  const python = execSync('command -v python3').toString().trim();
  const launcher = path.join(profile, 'host.sh');
  fs.writeFileSync(launcher, '#!/bin/sh\nexec /usr/bin/env -i PATH=/var/empty HOME=' + JSON.stringify(home) + ' ' + JSON.stringify(python) + ' '
    + JSON.stringify(path.join(H.EXT, '..', 'helper', 'host.py')) + '\n', { mode: 0o755 });
  const hosts = path.join(profile, 'NativeMessagingHosts');
  fs.mkdirSync(hosts);
  fs.writeFileSync(path.join(hosts, 'com.ai_pr_review.helper.json'), JSON.stringify({ name: 'com.ai_pr_review.helper', description: 'test', path: launcher, type: 'stdio', allowed_origins: ['chrome-extension://' + H.extensionId() + '/'] }));
}

for (const [scheme, size] of THEMES) {
  test('Checks entry and pane: axe and keyboard, ' + label((scheme as any), size), { skip }, async () => {
    const pw = H.playwright;
    const profile = tmp.mk('prr-profile-');
    checksHost(profile);
    const ext = H.copyExtension();
    const ctx = await pw.chromium.launchPersistentContext(profile, {
      executablePath: H.chromePath, headless: false, colorScheme: scheme, viewport: size,
      args: ['--headless=new', '--host-resolver-rules=MAP github.com ~NOTFOUND', '--disable-extensions-except=' + ext, '--load-extension=' + ext]
    });
    try {
      if (!ctx.serviceWorkers().length) await ctx.waitForEvent('serviceworker', { timeout: 15000 });
      await H.agree(ctx);
      const html = fs.readFileSync(path.join(__dirname, 'fixtures', 'checks-page.html'), 'utf8').replace('__MODE__', scheme)
        .replace('__COMMIT__', '<a href="/acme/widgets/pull/12/commits/1234567890abcdef1234567890abcdef12345678">1234567</a>');
      const page = await ctx.newPage();
      await page.route('https://github.com/**', (route: any) => (route.request().url().split('?')[0].split('#')[0] === CHECKS_URL ? route.fulfill({ contentType: 'text/html', body: html }) : route.abort()));
      await page.goto(CHECKS_URL, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => ['ready', 'selected'].includes((document.documentElement.dataset.prrChecksState as any)), null, { timeout: 15000 });
      await page.addScriptTag({ content: AXE_SOURCE });
      await theme(page, (scheme as any));
      const entry = '[data-prr-checks="group"]';
      assert.deepEqual(await violations(page, [entry]), [], 'axe on the entry');
      assert.deepEqual((await focusRing(page, entry)).problems, [], 'focus ring on the entry');
      await page.locator('[data-prr-checks="row"]').click();
      await page.waitForFunction(() => document.documentElement.dataset.prrChecksState === 'selected');
      await page.waitForFunction(() => !!document.getElementById('prr-checks-pane')?.shadowRoot?.querySelector('[data-part="tab"] .prr-checked li'), null, { timeout: 15000 });
      assert.deepEqual(await violations(page, ['#prr-checks-pane']), [], 'axe on the pane');
      assert.deepEqual(await names(page, '#prr-checks-pane'), [], 'every control has a name');
      assert.deepEqual((await focusRing(page, '#prr-checks-pane')).problems, [], 'focus rings in the pane');
    } finally { await ctx.close(); }
  });
}

// ---------- the side panel: the unfinished pull requests ----------

async function panelPage(scheme: string, size: any) {
  const ctx = await launchWith(scheme);
  const worker = ctx.serviceWorkers()[0];
  await worker.evaluate(async () => {
    const record = (pr: any, pending: any) => ({ schema: 1, login: 'ada', owner: 'acme', repo: 'widgets', pr, title: 'Change number ' + pr, pending, ids: [], kept: false, seen: Number(pr) });
    await chrome.storage.local.set({ 'prr.login': 'ada', 'prr.seen.ada acme/widgets#42': record('42', 2), 'prr.seen.ada acme/widgets#43': record('43', 1) });
  });
  await H.open(ctx, PR_URL, H.fixture('classic-conversation.html'));
  const tabId = await worker.evaluate(async () => (await chrome.tabs.query({ url: 'https://github.com/*' }))[0].id);
  const panel = await ctx.newPage();
  await panel.setViewportSize(size.width < 500 ? size : { width: 400, height: 860 });
  await panel.addInitScript(() => { chrome.tabs.update = ((async () => {}) as any); });
  await panel.addInitScript({ content: AXE_SOURCE });
  await panel.goto('chrome-extension://' + H.extensionId() + '/panel/panel.html?tab=' + tabId);
  await panel.waitForSelector('.prrv-row', { timeout: 10000 });
  await panel.waitForTimeout(500);
  return { ctx, panel };
}

for (const [scheme, size] of THEMES) {
  test('side panel: axe and keyboard, ' + label((scheme as any), size), { skip }, async () => {
    const s = await panelPage((scheme as any), size);
    try {
      const { panel } = s;
      assert.deepEqual(await violations(panel, ['body']), [], 'axe');
      assert.deepEqual(await names(panel, 'body'), [], 'every control has a name');
      const ring = await focusRing(panel, 'body');
      assert.deepEqual(ring.problems, [], 'focus rings');
      assert.ok(ring.checked >= 3, 'controls found: ' + ring.checked);
      assert.ok(await panel.locator('[role=status][aria-live=polite]').count() >= 1, 'live region');
      // Tab reaches controls one after another
      const want = await panel.evaluate((picks: any) => Array.from(document.querySelectorAll(picks)).filter((n) => !n.disabled).filter((n) => n.tabIndex >= 0).filter((n) => n.getClientRects().length > 0).length, CONTROLS);
      const seen = new Set();
      await panel.evaluate(() => { (document.activeElement as any)?.blur(); });
      for (let i = 0; i < want + 10; i += 1) {
        await panel.keyboard.press('Tab');
        seen.add(await panel.evaluate(() => Array.from(document.querySelectorAll('*')).indexOf((document.activeElement as any))));
      }
      seen.delete(-1);
      assert.ok(seen.size >= Math.min(want, 5), 'Tab moves through the controls: ' + seen.size + ' of ' + want);
    } finally { await s.ctx.close(); }
  });
}

// ---------- the preferences page (options/options.html), with the real helper and no gh ----------

const RUN = 'import sys, json; sys.path.insert(0, sys.argv[1]); import host as ext_host; print(json.dumps(ext_host.answer(json.loads(sys.stdin.read()))))';

for (const [scheme, size] of THEMES) {
  test('preferences page: axe and keyboard, ' + label((scheme as any), size), { skip }, async () => {
    const dir = tmp.mk('prr-a11y-opt-');
    fs.mkdirSync(path.join(dir, 'bin'));
    fs.writeFileSync(path.join(dir, 'bin', 'gh'), '#!/bin/sh\necho "github.com"\necho "  Logged in to github.com account octocat (keyring)"\n', { mode: 0o755 });
    const env = { PATH: path.join(dir, 'bin') + path.delimiter + '/usr/bin:/bin', REVIEW_SETTINGS_FILE: path.join(dir, 'review-settings.json'), HOME: dir };
    const host = (msg: any) => JSON.parse(execFileSync('python3', ['-I', '-c', RUN, path.join(H.EXT, '..', 'helper')], { input: JSON.stringify(msg), env }).toString());
    const ctx = await H.launch(scheme);
    try {
      const page = await ctx.newPage();
      await page.setViewportSize(size);
      await page.exposeFunction('prrHost', (msg: any) => host(msg));
      await page.addInitScript(() => { chrome.runtime.sendNativeMessage = (((name: string, msg: any, cb: any) => { window.prrHost(msg).then((r: any) => cb(r)); }) as any); });
      await page.addInitScript({ content: AXE_SOURCE });
      await page.goto('chrome-extension://' + H.extensionId() + '/options/options.html');
      await page.waitForFunction(() => document.documentElement.dataset.ready === 'true');
      await page.waitForTimeout(300);
      assert.deepEqual(await violations(page, ['body']), [], 'axe');
      assert.deepEqual(await names(page, 'body'), [], 'every control has a name');
      const ring = await focusRing(page, 'body');
      assert.deepEqual(ring.problems, [], 'focus rings');
      assert.ok(ring.checked >= 10, 'controls: ' + ring.checked);
      assert.ok(await page.locator('[role=status][aria-live=polite]').count() >= 2, 'live regions');
      assert.ok(await page.locator('[role=alert]').count() >= 1, 'error regions');
    } finally { await ctx.close(); }
  });
}

// ---------- the side panel: the switch, Preferences and the links ----------

for (const scheme of ['light', 'dark']) {
  test('side panel head and foot: axe, names and focus rings, on and off, ' + scheme, { skip }, async () => {
    const ctx = await H.launch(scheme);
    try {
      const page = await ctx.newPage();
      await page.setViewportSize({ width: 300, height: 700 });
      await page.addInitScript({ content: AXE_SOURCE });
      // a helper that answers, so no warning is drawn
      await page.addInitScript(() => {
        chrome.runtime.sendNativeMessage = (((name: string, msg: any, cb: any) => cb({ ok: true, v: (msg as any).v, commands: 'ok', tools: { gh: true }, signed_in: true })) as any);
      });
      await page.goto('chrome-extension://' + H.extensionId() + '/panel/panel.html');
      await page.waitForTimeout(300);
      for (const state of ['on', 'off']) {
        if (state === 'off') { await page.getByRole('switch').click(); await page.waitForTimeout(300); }
        assert.deepEqual(await violations(page, ['body']), [], 'axe, ' + state);
      }
      assert.deepEqual(await names(page, 'body'), [], 'every control has a name');
      const ring = await focusRing(page, 'body');
      assert.deepEqual(ring.problems, [], 'focus rings');
      assert.equal(ring.shown, 7, 'Preferences, the switch, Refresh, the inbox link, Dismiss or Connect your AI, and the two feedback links');
    } finally { await ctx.close(); }
  });
}

// ---------- the labels on GitHub's own rows of the Checks tab ----------

for (const [scheme, size] of THEMES) {
  test('Checks tab labels: axe, focus rings and a spoken reason, ' + label((scheme as any), size), { skip }, async () => {
    const ctx = await launchWith((scheme as any));
    try {
      await ctx.serviceWorkers()[0].evaluate(standIn.install, fixture());
      const page = await H.open(ctx, PR_URL + '/checks', H.fixture('checks-jobs.html').replace('__MODE__', scheme));
      await page.setViewportSize(size);
      await page.waitForFunction(() => document.documentElement.dataset.prrCheckNotesState === 'on', null, { timeout: 10000 });
      await page.evaluate(() => document.querySelectorAll('aside details').forEach((d) => { (d as any).open = true; }));
      await page.addScriptTag({ content: AXE_SOURCE });
      await theme(page, (scheme as any));
      assert.equal(await page.locator('[data-prr-check-note="job"]').count(), 2);
      assert.deepEqual(await violations(page, ['[data-prr-check-note]']), [], 'axe on the labels and the line under each workflow');
      const ring = await focusRing(page, 'aside');
      assert.deepEqual(ring.problems, [], 'focus rings');
      assert.match(await page.locator('[data-prr-check-note="job"]').first().innerText(), /Passes on main\./, 'the reason is on the page');
    } finally { await ctx.close(); }
  });
}
