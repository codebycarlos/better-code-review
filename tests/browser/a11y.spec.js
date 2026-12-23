// Accessibility of every extension surface in light, dark and phone width: axe plus keyboard checks.
// Environment: PRR_PLAYWRIGHT, PRR_CHROME, PRR_AXE (the path of axe.min.js; default: the extension's node_modules/axe-core).
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const tmp = require('./tmp.js');
const { execFileSync, execSync } = require('node:child_process');
const H = require('./harness');
const ACT = require('./actions-support.js');
const V3 = require('./v3-support.js');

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
const label = (scheme, size) => scheme + (size.width < 500 ? ' phone' : '');
const CONTROLS = 'button, a[href], input, select, textarea, summary';

// ---------- shared helpers ----------

// serious and critical violations inside the named scopes; a selector that matches nothing is left out, and one has to match
async function violations(page, scopes, exclude = []) {
  const found = [];
  for (const sel of scopes) if (await page.locator(sel).count()) found.push(sel);
  assert.ok(found.length, 'none of ' + scopes.join(', ') + ' is on the page');
  const result = await page.evaluate(([include, rules, skip]) => window.axe.run({ include: include.map((s) => [s]), exclude: skip.map((s) => [s]) }, { runOnly: rules }), [found, RULES, exclude]);
  const weighty = result.violations.filter((v) => ['serious', 'critical'].includes(v.impact));
  return weighty.map((v) => v.id + ' (' + v.impact + '): ' + v.nodes.slice(0, 3).map((n) => n.target.join(' ') + ' ' + n.html.slice(0, 80) + ' ' + (n.any[0] ? n.any[0].message : '')).join(' | '));
}

// The fixture page has none of GitHub's stylesheet. Our menu items take GitHub's own classes and so its sizes: this is GitHub's
// rule for a menu item, so axe measures our items at the size they have on github.com (29px tall on the live Conversation tab,
// measured 2026-12-20). GitHub's own three-dot button is left out of that scan: its size is not ours to set.
const GITHUB_MENU = '.dropdown-item{display:block;padding:4px 8px 4px 16px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;line-height:1.5;font-size:14px}' +
  '.btn-link.dropdown-item{width:100%;text-align:left;background:none;border:0}';
const THREE_DOTS = 'summary.timeline-comment-action';

// GitHub's own styles are absent here: this sets the theme attribute and colours GitHub would
async function theme(page, scheme) {
  await page.evaluate((mode) => {
    document.documentElement.setAttribute('data-color-mode', mode);
    const style = document.getElementById('a11y-theme') ?? document.head.appendChild(Object.assign(document.createElement('style'), { id: 'a11y-theme' }));
    const tokens = ':root{--bgColor-default:#0d1117;--bgColor-muted:#151b23;--fgColor-default:#f0f6fc;--fgColor-muted:#9198a1;--borderColor-default:#3d444d;--bgColor-neutral-muted:#656c7633;--bgColor-attention-muted:#bb800926;--button-default-bgColor-rest:#212830;--button-default-bgColor-hover:#262c36;--button-default-borderColor-rest:#3d444d;--button-default-bgColor-selected:#262c36;--button-default-bgColor-active:#2a313c;--borderColor-muted:#3d444db3;--fgColor-attention:#d29922;--fgColor-danger:#f85149;--fgColor-accent:#4493f8;--fgColor-success:#3fb950;--fgColor-severe:#f0883e;--borderColor-attention-emphasis:#9e6a03;--borderColor-danger-emphasis:#da3633;--focus-outlineColor:#1f6feb}';
    style.textContent = (mode === 'dark' ? tokens : '') + 'body{background:' + (mode === 'dark' ? '#0d1117' : '#fff') + ' !important;color:' + (mode === 'dark' ? '#f0f6fc' : '#1f2328') + '}';
  }, scheme);
  await page.waitForTimeout(150);
}

// focus ring and focusability of every control in a scope; a key press first puts the page in keyboard mode, which :focus-visible needs
async function focusRing(page, scope) {
  await page.keyboard.press('Shift');
  return page.evaluate(([sel, picks]) => {
    const out = [];
    const all = [];
    const walk = (root) => root.querySelectorAll(picks + ', [tabindex]').forEach((n) => { all.push(n); });
    document.querySelectorAll(sel).forEach((r) => { walk(r); if (r.shadowRoot) walk(r.shadowRoot); });
    const folded = (n) => { const d = n.closest('details:not([open])'); return d ? !d.querySelector(':scope > summary')?.contains(n) : false; };
    all.filter((n) => !n.disabled).filter((n) => n.tabIndex >= 0).filter((n) => n.getClientRects().length > 0).filter((n) => !folded(n)).forEach((n) => {
      n.focus();
      const s = getComputedStyle(n);
      const drawn = s.outlineStyle !== 'none' ? parseFloat(s.outlineWidth) > 0 : false;
      const ring = drawn ? true : s.boxShadow !== 'none';
      const held = n.getRootNode().activeElement ?? document.activeElement;
      const text = (n.textContent || n.getAttribute('aria-label') || n.id || '').trim().slice(0, 30);
      if (!ring) out.push('no focus ring: ' + n.tagName + ' ' + text);
      if (held !== n) out.push('cannot take focus: ' + n.tagName + ' ' + text);
    });
    return { checked: all.length, problems: out };
  }, [scope, CONTROLS]);
}

// every control in a scope has an accessible name
async function names(page, scope) {
  return page.evaluate(([sel, picks]) => {
    const out = [];
    document.querySelectorAll(sel).forEach((r) => {
      const list = Array.from(r.querySelectorAll(picks));
      if (r.shadowRoot) list.push(...r.shadowRoot.querySelectorAll(picks));
      list.forEach((n) => {
        const own = (n.getAttribute('aria-label') || n.textContent || n.getAttribute('title') || '').trim();
        const first = n.labels?.[0];
        const byLabel = first ? first.textContent.trim() : '';
        const by = n.getAttribute('aria-labelledby');
        const ref = by ? by.split(' ').map((id) => (document.getElementById(id) || {}).textContent || '').join('').trim() : '';
        const named = own || byLabel || ref;
        if (!named) out.push(n.tagName + '#' + n.id + '.' + n.className);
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

function installStub(fx) {
  self.__fx = fx;
  chrome.runtime.sendNativeMessage = (_name, msg, cb) => {
    const f = self.__fx;
    const ok = (extra) => Object.assign({ v: 2, ok: true }, JSON.parse(JSON.stringify(extra)));
    const row = { id: 'rev-1', owner: 'acme', repo: 'widgets', pr: '42', head_sha: f.head, created_at: '2026-12-20T10:00:00Z', findings: f.findings.length };
    let reply;
    if (msg.op === 'review_status') reply = ok(f.status ?? { running: null, last: null, review: null, preset: 'standard', estimate: { percent: 3 }, limits: { running: 0, max: 3 } });
    else if (msg.op === 'github_info') reply = ok({ login: 'secretperson', state: 'OPEN', author: 'someone', head: f.pageHead ?? f.head, own: false, unavailable: '' });
    else if (msg.op === 'list_reviews') reply = ok({ reviews: f.none ? [] : [row], pick: f.none ? '' : row.id });
    else if (msg.op === 'all_reviews') reply = ok({ reviews: f.reviews, total: f.reviews.length });
    else if (msg.op === 'pr_state') reply = ok({ states: Object.fromEntries(msg.review_ids.map((id) => [id, { state: 'open', head_sha: f.head, comments: { total: 2, added: 2, submitted: false }, error: '' }])) });
    else if (msg.op === 'get_review') reply = ok({ review: { id: 'rev-1', key: 'k', head_sha: f.head, title: 'Add the widget cache' }, verdict: { decision: 'Request changes', counts: {} }, findings: f.findings, next: null, total: f.findings.length, skipped: 0 });
    else if (msg.op === 'pending_comments') reply = ok({ key: 'k', comments: f.findings.slice(0, 3).map((x, i) => ({ finding: x.id, comment_id: 1000 + i, comment_node_id: 'N' + i })), unavailable: '' });
    else if (msg.op === 'get_part') reply = ok({ review: { id: 'rev-1', key: 'k', head_sha: f.head }, part: msg.part, data: (f.parts ?? {})[msg.part] ?? f.part, rows_key: null, next: null, total: 0 });
    else if (msg.op === 'pr_checks') reply = ok(f.checks);
    else if (msg.op === 'addressed') reply = ok(f.addressed);
    else if (msg.op === 'settings') reply = ok({ features: [{ key: 'detailed_walkthrough', value: false }] });
    else reply = { v: 2, ok: false, state: 'bad-op', detail: msg.op };
    setTimeout(() => cb(reply), 5);
  };
}

const OLD = 'b'.repeat(40);
const CHECKS = {
  base: 'main', head: HEAD, unavailable: '', cached: false, counts: { total: 3, failed: 2, cancelled: 0, pending: 0, passed: 1, skipped: 0, inherited: 1 },
  checks: [
    { name: 'eslint', workflow: 'Code Linting', state: 'failed', link: 'https://github.com/acme/widgets/actions/runs/500/job/5002', inherited: false, note: 'Passes on main.' },
    { name: 'cypress (1)', workflow: 'Cypress Tests', state: 'failed', link: 'https://github.com/acme/widgets/actions/runs/600/job/6001', inherited: true, note: 'Also fails on main.' },
    { name: 'build', workflow: 'Build', state: 'passed', link: 'https://github.com/acme/widgets/actions/runs/700/job/7001', inherited: null, note: '' }
  ]
};
const COMPARE_URL = 'https://github.com/acme/widgets/compare/' + OLD + '...' + HEAD;
const OLD_REVIEW = {
  running: null, last: null, preset: 'standard', estimate: { percent: 3 }, limits: { running: 0, max: 3 }, comments: { on_github: 1, unavailable: '' },
  review: { id: 'rev-1', head_sha: OLD, created_at: '2026-12-20T10:00:00Z', findings: 1, matches_head: false, decision: 'Comment', rules: 3 }
};
const addressedRow = (id, state, more) => Object.assign({
  id, path: 'src/cache.ts', line: 10 + id, pending: false, state, resolved: state === 'Resolved', outdated: state === 'Outdated', changed: state === 'Code changed nearby' ? true : null,
  replies: state === 'Replied' ? 1 : 0, url: 'https://github.com/acme/widgets/pull/42#discussion_r' + id, excerpt: 'Please rename ' + id, hunk: [], compare_url: COMPARE_URL
}, more);
const ADDRESSED = {
  login: 'reviewer', head: HEAD, total: 3, threads_known: true, unavailable: '',
  counts: { Resolved: 1, Outdated: 0, 'Code changed nearby': 1, Replied: 1, 'No change': 0, 'Not known': 0 },
  comments: [addressedRow(101, 'Code changed nearby', { hunk: ['@@ -8,3 +8,3 @@', ' keep', '-old', '+new'] }), addressedRow(102, 'Resolved'), addressedRow(105, 'Replied')]
};

function fixture() {
  const findings = [];
  for (let i = 1; i <= 6; i++) {
    const tier = i <= 2 ? 'blocks' : i <= 4 ? 'fix' : 'nitpick';
    findings.push({ id: 'f' + i, rank: i, path: 'src/file' + i + '.ts', line: 10 + i, start_line: null, side: 'RIGHT', tier, severity: tier === 'blocks' ? 'High' : '',
      headline: 'Headline ' + i, body: i === 3 ? 'Use a const.\n\n```suggestion\nconst answer = 42;\n```' : 'Body ' + i, quote: '', convention: '', rule_title: '' });
  }
  const reviews = [];
  for (let i = 1; i <= 8; i++) {
    reviews.push({ id: 'acme-widgets-' + (100 + i), owner: 'acme', repo: 'widgets', pr: 100 + i, title: 'Change number ' + i, head_sha: HEAD,
      created_at: new Date(Date.now() - i * 3600 * 1000).toISOString(), verdict: i % 2 ? 'Request changes' : 'Approve', findings: i, archived: i === 6 });
  }
  return { head: HEAD, findings, reviews, part: PART, checks: CHECKS, addressed: ADDRESSED };
}

async function launchWith(scheme) {
  const ctx = await H.launch(scheme);
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'https://github.com' }).catch(() => {});
  return ctx;
}

for (const [scheme, size] of THEMES) {
  test('Show reason panel and a failure under the comment: axe and keyboard, ' + label(scheme, size), { skip }, async () => {
    const ctx = await ACT.launch({ colorScheme: scheme, report: (data) => { Object.assign(data.findings.find((f) => f.id === 'f1'), FULL_REASON); } });
    try {
      const page = await ACT.openRows(ctx);
      await page.setViewportSize(size);
      await page.addScriptTag({ content: AXE_SOURCE });
      await page.addStyleTag({ content: GITHUB_MENU });
      await theme(page, scheme);
      const scope = '.prr-under';
      await ACT.openMenu(page);
      await ACT.item(page, 'Show reason').focus();
      await page.keyboard.press('Enter');
      const panel = page.getByRole('region', { name: 'AI review reason' });
      await panel.waitFor();
      assert.deepEqual(await panel.locator('dt').allInnerTexts(), ['The convention', 'Why it exists', 'In this change', 'Flagged code', 'Final check']);
      assert.equal(await page.locator(scope + ' h4').count(), 1, 'one heading: what the finding rests on');
      assert.deepEqual(await names(page, scope), [], 'every control has a name');
      assert.deepEqual(await violations(page, [scope]), [], 'axe: the reason panel');
      const ring = await focusRing(page, scope);
      assert.deepEqual(ring.problems, [], 'focus rings');
      assert.ok(ring.checked >= 3, 'the panel, Close reason and Show more');
      const sizes = await page.locator(scope + ' button').evaluateAll((list) => list.filter((n) => n.getClientRects().length).map((n) => { const r = n.getBoundingClientRect(); return Math.min(r.width, r.height); }));
      assert.ok(sizes.length >= 2 && sizes.every((s) => s >= 24), 'targets of 24px or more: ' + sizes);
      await panel.getByRole('button', { name: 'Show more' }).focus();
      await page.keyboard.press('Enter');
      await panel.getByRole('button', { name: 'Show less' }).waitFor();
      assert.deepEqual(await violations(page, [scope]), [], 'axe: the whole rule shown');
      await page.keyboard.press('Escape');
      assert.equal(await page.locator(scope).count(), 0, 'Escape closes the panel');
      assert.equal(await page.evaluate(() => document.activeElement.matches('summary')), true, 'focus is back on the three dots');
      await ACT.choose(page, 'Open in Zed');
      await ACT.said(page, 'No local clone of vitejs/vite was found under ~/Code. Clone it under ~/Code.');
      assert.deepEqual(await names(page, scope), [], 'Dismiss has a name');
      assert.deepEqual(await violations(page, [scope]), [], 'axe: the failure, contrast included');
      const failed = await focusRing(page, scope);
      assert.deepEqual(failed.problems, [], 'focus ring on Dismiss');
      assert.equal(await page.locator(scope + ' [role=status], ' + scope + ' [role=alert], ' + scope + ' [aria-live]').count(), 0, 'no live region under a comment');
      assert.equal(await page.locator('.prr-live [role=status][aria-live=polite]').count(), 1, 'one polite live region for the page');
      assert.deepEqual(await violations(page, ['.prr-live']), [], 'axe: the live region');
    } finally { await ctx.close(); }
  });
}

// ---------- the Claude row, its dialog and the Walkthrough block ----------

async function conversation(scheme, size, none = false) {
  const ctx = await launchWith(scheme);
  const worker = ctx.serviceWorkers()[0];
  await worker.evaluate(installStub, Object.assign(fixture(), { none }));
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
  test('Claude row and Walkthrough block: axe and keyboard, ' + label(scheme, size), { skip }, async () => {
    const s = await conversation(scheme, size);
    try {
      const { page } = s;
      assert.equal(await page.locator('[data-prr-row="claude"] [role=status]').count(), 1, 'live region on the row');
      await page.locator('.prr-wt-host summary').first().click();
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
    assert.match(await page.locator('[data-prr-confirm]').getAttribute('data-prr-dialog'), /^Start an AI review of this pull request\?/);
    // the dialog's shadow root is closed, which makes focus inside it show as its host
    const inside = () => page.evaluate(() => document.activeElement?.hasAttribute('data-prr-confirm') === true);
    assert.equal(await inside(), true, 'focus starts in the dialog');
    for (let i = 0; i < 5; i += 1) { await page.keyboard.press('Tab'); assert.equal(await inside(), true, 'Tab ' + (i + 1) + ' stays inside'); }
    for (let i = 0; i < 3; i += 1) { await page.keyboard.press('Shift+Tab'); assert.equal(await inside(), true, 'Shift+Tab stays inside'); }
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('[data-prr-confirm]').count(), 0, 'Escape closes it');
    assert.equal(await page.evaluate(() => document.activeElement.dataset.prrAction), 'review', 'focus returns to its opener');
  } finally { await s.ctx.close(); }
});

// ---------- the Checks entry ----------

function checksHost(profile) {
  const runs = fs.realpathSync(tmp.mk('prr-a11y-runs-'));
  fs.copyFileSync(path.join(H.EXT, '..', 'tests', 'fixtures', 'extension', 'review-parts.json'), path.join(runs, 'fixture-parts.json'));
  const python = execSync('command -v python3').toString().trim();
  const launcher = path.join(profile, 'host.sh');
  fs.writeFileSync(launcher, '#!/bin/sh\nexec /usr/bin/env -i PATH=/var/empty HOME=/var/empty REVIEW_RUNS_DIR=' + JSON.stringify(runs) + ' ' + JSON.stringify(python) + ' '
    + JSON.stringify(path.join(H.EXT, '..', 'helper', 'host.py')) + '\n', { mode: 0o755 });
  const hosts = path.join(profile, 'NativeMessagingHosts');
  fs.mkdirSync(hosts);
  fs.writeFileSync(path.join(hosts, 'com.ai_pr_review.helper.json'), JSON.stringify({ name: 'com.ai_pr_review.helper', description: 'test', path: launcher, type: 'stdio', allowed_origins: ['chrome-extension://' + H.extensionId() + '/'] }));
}

for (const [scheme, size] of THEMES) {
  test('Checks entry and pane: axe and keyboard, ' + label(scheme, size), { skip }, async () => {
    const pw = require(process.env.PRR_PLAYWRIGHT);
    const profile = tmp.mk('prr-profile-');
    checksHost(profile);
    const ext = H.copyExtension();
    const ctx = await pw.chromium.launchPersistentContext(profile, {
      executablePath: String(process.env.PRR_CHROME ?? pw.chromium.executablePath()), headless: false, colorScheme: scheme, viewport: size,
      args: ['--headless=new', '--disable-extensions-except=' + ext, '--load-extension=' + ext]
    });
    try {
      if (!ctx.serviceWorkers().length) await ctx.waitForEvent('serviceworker', { timeout: 15000 });
      const html = fs.readFileSync(path.join(__dirname, 'fixtures', 'checks-page.html'), 'utf8').replace('__MODE__', scheme)
        .replace('__COMMIT__', '<a href="/acme/widgets/pull/12/commits/1234567890abcdef1234567890abcdef12345678">1234567</a>');
      const page = await ctx.newPage();
      await page.route('https://github.com/**', (route) => (route.request().url().split('?')[0].split('#')[0] === CHECKS_URL ? route.fulfill({ contentType: 'text/html', body: html }) : route.abort()));
      await page.goto(CHECKS_URL, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => ['ready', 'selected'].includes(document.documentElement.dataset.prrChecksState), null, { timeout: 15000 });
      await page.addScriptTag({ content: AXE_SOURCE });
      await theme(page, scheme);
      const entry = '[data-prr-checks="group"]';
      assert.deepEqual(await violations(page, [entry]), [], 'axe on the entry');
      assert.deepEqual((await focusRing(page, entry)).problems, [], 'focus ring on the entry');
      await page.locator('[data-prr-checks="row"]').click();
      await page.waitForFunction(() => document.documentElement.dataset.prrChecksState === 'selected');
      await page.waitForFunction(() => !!document.getElementById('prr-checks-pane')?.shadowRoot?.querySelector('[data-part="findings"] li'), null, { timeout: 15000 });
      assert.deepEqual(await violations(page, ['#prr-checks-pane']), [], 'axe on the pane');
      assert.deepEqual(await names(page, '#prr-checks-pane'), [], 'every control has a name');
      assert.deepEqual((await focusRing(page, '#prr-checks-pane')).problems, [], 'focus rings in the pane');
    } finally { await ctx.close(); }
  });
}

// ---------- the side panel: the saved reviews ----------

async function panelPage(scheme, size) {
  const ctx = await launchWith(scheme);
  const worker = ctx.serviceWorkers()[0];
  await worker.evaluate(installStub, fixture());
  await H.open(ctx, PR_URL, H.fixture('classic-conversation.html'));
  const tabId = await worker.evaluate(async () => (await chrome.tabs.query({ url: 'https://github.com/*' }))[0].id);
  const panel = await ctx.newPage();
  await panel.setViewportSize(size.width < 500 ? size : { width: 400, height: 860 });
  await panel.addInitScript(() => { chrome.tabs.update = async () => {}; });
  await panel.addInitScript({ content: AXE_SOURCE });
  await panel.goto('chrome-extension://' + H.extensionId() + '/panel/panel.html?tab=' + tabId);
  await panel.waitForSelector('.prrv-row', { timeout: 10000 });
  await panel.waitForTimeout(500);
  return { ctx, panel };
}

for (const [scheme, size] of THEMES) {
  test('side panel saved reviews: axe and keyboard, ' + label(scheme, size), { skip }, async () => {
    const s = await panelPage(scheme, size);
    try {
      const { panel } = s;
      assert.deepEqual(await violations(panel, ['body']), [], 'axe');
      assert.deepEqual(await names(panel, 'body'), [], 'every control has a name');
      const ring = await focusRing(panel, 'body');
      assert.deepEqual(ring.problems, [], 'focus rings');
      assert.ok(ring.checked >= 3, 'controls found: ' + ring.checked);
      assert.ok(await panel.locator('[role=status][aria-live=polite]').count() >= 1, 'live region');
      // Tab reaches controls one after another
      const want = await panel.evaluate((picks) => Array.from(document.querySelectorAll(picks)).filter((n) => !n.disabled).filter((n) => n.tabIndex >= 0).filter((n) => n.getClientRects().length > 0).length, CONTROLS);
      const seen = new Set();
      await panel.evaluate(() => { document.activeElement?.blur(); });
      for (let i = 0; i < want + 10; i += 1) {
        await panel.keyboard.press('Tab');
        seen.add(await panel.evaluate(() => Array.from(document.querySelectorAll('*')).indexOf(document.activeElement)));
      }
      seen.delete(-1);
      assert.ok(seen.size >= Math.min(want, 5), 'Tab moves through the controls: ' + seen.size + ' of ' + want);
    } finally { await s.ctx.close(); }
  });
}

// ---------- the review bar on Files changed ----------

async function barPage(scheme, size) {
  const ctx = await launchWith(scheme);
  const worker = ctx.serviceWorkers()[0];
  await worker.evaluate(installStub, fixture());
  const page = await H.open(ctx, PR_URL + '/changes', H.fixture('capture-react-files-viewed.html'));
  await page.setViewportSize(size);
  await page.waitForFunction(() => document.documentElement.dataset.prrBarState === 'shown', null, { timeout: 10000 });
  await page.addScriptTag({ content: AXE_SOURCE });
  await theme(page, scheme);
  return { ctx, page };
}

for (const [scheme, size] of THEMES) {
  test('Review bar: axe, names, keyboard and focus, ' + label(scheme, size), { skip }, async () => {
    const s = await barPage(scheme, size);
    try {
      const { page } = s;
      const host = '.prr-bar-host';
      const toggle = page.locator(host + ' button.toggle');
      assert.equal(await toggle.getAttribute('aria-expanded'), 'false', 'folded at first');
      await toggle.focus();
      await page.keyboard.press('Enter');
      assert.equal(await toggle.getAttribute('aria-expanded'), 'true', 'Enter opens the groups');
      assert.deepEqual(await names(page, host), [], 'every control has a name');
      assert.deepEqual(await violations(page, [host]), [], 'axe on the bar');
      const ring = await focusRing(page, host);
      assert.deepEqual(ring.problems, [], 'focus rings');
      assert.ok(ring.checked >= 4, 'controls found: ' + ring.checked);
      assert.equal(await page.locator(host + ' [role=status]').count(), 1, 'the result of a copy is announced');
      await page.keyboard.press('Shift');
      const chip = page.locator('[data-prr-chip="group"]').first();
      assert.ok(await chip.getAttribute('aria-description'), 'the group chip says why the group exists');
    } finally { await s.ctx.close(); }
  });
}

// ---------- the See what changed link and the addressed chip ----------

async function reReview(scheme, size) {
  const ctx = await launchWith(scheme);
  const worker = ctx.serviceWorkers()[0];
  await worker.evaluate(installStub, Object.assign(fixture(), { head: OLD, pageHead: HEAD, status: OLD_REVIEW }));
  const comments = [{ dom: 'r101', text: 'Please rename 101' }, { dom: 'discussion_r102', text: 'Please rename 102' }, { dom: 'r103', text: 'Please rename 103', pending: true }];
  const page = await H.open(ctx, PR_URL, V3.conversationWith(comments));
  await page.setViewportSize(size);
  await page.waitForFunction(() => document.documentElement.dataset.prrAddressedState === 'shown', null, { timeout: 10000 });
  await page.waitForSelector('[data-prr-row="claude"] .prr-rr-state', { timeout: 10000 });
  await page.waitForTimeout(300);
  await page.addScriptTag({ content: AXE_SOURCE });
  await theme(page, scheme);
  return { ctx, page, worker };
}

for (const [scheme, size] of THEMES) {
  test('addressed chips and the See what changed link: axe, names and focus, ' + label(scheme, size), { skip }, async () => {
    const s = await reReview(scheme, size);
    try {
      const { page } = s;
      assert.equal(await page.locator('[data-prr-chip="addressed"]').count(), 2, 'a chip on each submitted comment');
      const scopes = ['.prr-addr-row', '[data-prr-row="claude"]'];
      assert.deepEqual(await violations(page, scopes), [], 'axe');
      assert.deepEqual(await names(page, scopes.join(',')), [], 'every control has a name');
      const ring = await focusRing(page, scopes.join(','));
      assert.deepEqual(ring.problems, [], 'focus rings');
      const chip = page.locator('[data-prr-chip="addressed"]').first();
      assert.ok((await chip.getAttribute('aria-label') ?? await chip.innerText()).trim().length > 0, 'the chip says its state in words');
      assert.ok(await page.locator('[data-prr-row="claude"] a.prr-rr-link', { hasText: 'See what changed' }).count() >= 1, 'the See what changed link is a real link');
    } finally { await s.ctx.close(); }
  });
}

// ---------- the preferences page (options/options.html), with the real helper and no gh ----------

const RUN = 'import sys, json; sys.path.insert(0, sys.argv[1]); import ext_host; print(json.dumps(ext_host.answer(json.loads(sys.stdin.read()))))';

for (const [scheme, size] of THEMES) {
  test('preferences page: axe and keyboard, ' + label(scheme, size), { skip }, async () => {
    const dir = tmp.mk('prr-a11y-opt-');
    fs.mkdirSync(path.join(dir, 'bin'));
    fs.writeFileSync(path.join(dir, 'bin', 'gh'), '#!/bin/sh\necho "github.com"\necho "  Logged in to github.com account octocat (keyring)"\n', { mode: 0o755 });
    const env = { PATH: path.join(dir, 'bin') + path.delimiter + '/usr/bin:/bin', REVIEW_SETTINGS_FILE: path.join(dir, 'review-settings.json'), HOME: dir };
    const host = (msg) => JSON.parse(execFileSync('python3', ['-I', '-c', RUN, path.join(H.EXT, '..', 'helper')], { input: JSON.stringify(msg), env }).toString());
    const ctx = await H.launch(scheme);
    try {
      const page = await ctx.newPage();
      await page.setViewportSize(size);
      await page.exposeFunction('prrHost', (msg) => host(msg));
      await page.addInitScript(() => { chrome.runtime.sendNativeMessage = (name, msg, cb) => { window.prrHost(msg).then((r) => cb(r)); }; });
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

// ---------- the toolbar popup: the switch and its two buttons ----------

for (const scheme of ['light', 'dark']) {
  test('toolbar popup: axe, names and focus rings, on and off, ' + scheme, { skip }, async () => {
    const ctx = await H.launch(scheme);
    try {
      const page = await ctx.newPage();
      await page.setViewportSize({ width: 300, height: 160 });
      await page.addInitScript({ content: AXE_SOURCE });
      await page.goto('chrome-extension://' + H.extensionId() + '/popup/popup.html');
      await page.waitForTimeout(300);
      for (const state of ['on', 'off']) {
        if (state === 'off') { await page.getByRole('switch').click(); await page.waitForTimeout(300); }
        assert.deepEqual(await violations(page, ['body']), [], 'axe, ' + state);
      }
      assert.deepEqual(await names(page, 'body'), [], 'every control has a name');
      const ring = await focusRing(page, 'body');
      assert.deepEqual(ring.problems, [], 'focus rings');
      assert.equal(ring.checked, 3, 'the switch, Open side panel and Preferences');
    } finally { await ctx.close(); }
  });
}

// ---------- the labels on GitHub's own rows of the Checks tab ----------

for (const [scheme, size] of THEMES) {
  test('Checks tab labels: axe, focus rings and a spoken reason, ' + label(scheme, size), { skip }, async () => {
    const ctx = await launchWith(scheme);
    try {
      await ctx.serviceWorkers()[0].evaluate(installStub, fixture());
      const page = await H.open(ctx, PR_URL + '/checks', H.fixture('checks-jobs.html').replace('__MODE__', scheme));
      await page.setViewportSize(size);
      await page.waitForFunction(() => document.documentElement.dataset.prrCheckNotesState === 'on', null, { timeout: 10000 });
      await page.evaluate(() => document.querySelectorAll('aside details').forEach((d) => { d.open = true; }));
      await page.addScriptTag({ content: AXE_SOURCE });
      await theme(page, scheme);
      assert.equal(await page.locator('[data-prr-check-note="job"]').count(), 2);
      assert.deepEqual(await violations(page, ['[data-prr-check-note]']), [], 'axe on the labels and the line under each workflow');
      const ring = await focusRing(page, 'aside');
      assert.deepEqual(ring.problems, [], 'focus rings');
      assert.equal(await page.locator('[data-prr-check-note="job"]').first().getAttribute('aria-description'), 'Passes on main.', 'the reason is read out');
    } finally { await ctx.close(); }
  });
}
