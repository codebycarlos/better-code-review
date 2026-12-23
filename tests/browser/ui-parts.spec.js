// The summary, checked and details modules rendered from the helper's own replies for a real review, in a plain page
// No extension and no GitHub page: each module is loaded as a script, so GitHub's CSS variables are present or absent as the test chooses
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const tmp = require('./tmp.js');
const { execFileSync, execSync } = require('node:child_process');
const H = require('./harness');

const PLUGIN = path.resolve(H.EXT, '..');
const FIXTURE = path.join(PLUGIN, 'tests', 'fixtures', 'extension', 'review-parts.json');
const SHOTS = process.env.PRR_SHOTS || tmp.mk('prr-shots-');
const skip = H.skip;
const MODULES = ['summary', 'checked', 'details'];

function loadPlaywright() {
  const tries = [process.env.PRR_PLAYWRIGHT, 'playwright'];
  try { tries.push(path.join(execSync('npm root -g', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(), 'playwright')); } catch (e) { /* no npm */ }
  for (const t of tries.filter(Boolean)) { try { return require(t); } catch (e) { /* next */ } }
  return null;
}

// the three parts exactly as the helper sends them: get_part through host.py, every page joined
function realParts() {
  const dir = tmp.mk('prr-parts-');
  const root = fs.realpathSync(dir);
  fs.copyFileSync(FIXTURE, path.join(root, 'fixture-parts.json'));
  const code = [
    'import json, sys',
    'sys.path.insert(0, sys.argv[1])',
    'import host as ext_host',
    'out = {}',
    'for name in ("summary", "checked", "details"):',
    '    got = ext_host.answer({"v": 2, "op": "get_part", "caller": "extension", "review_id": "fixture-parts", "part": name})',
    '    assert got["ok"], got',
    '    out[name] = got["data"]',
    'print(json.dumps(out))'
  ].join('\n');
  const text = execFileSync('python3', ['-I', '-c', code, path.join(PLUGIN, 'helper')], { env: { ...process.env, REVIEW_RUNS_DIR: root } }).toString();
  return JSON.parse(text);
}

const GITHUB_DARK = ':root{--fgColor-default:#f0f6fc;--fgColor-muted:#9198a1;--bgColor-default:#0d1117;--bgColor-muted:#151b23;--borderColor-default:#3d444d;--fgColor-attention:#d29922;--bgColor-attention-muted:#bb800926}'
  + 'body{background:var(--bgColor-default)}';

async function open(browser, scheme, opts = {}) {
  const ctx = await browser.newContext({ colorScheme: scheme, viewport: { width: opts.width || 900, height: opts.height || 900 } });
  const page = await ctx.newPage();
  await page.setContent('<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head><body style="margin:0;padding:16px"><div id="host"></div></body></html>');
  if (opts.githubTokens) await page.addStyleTag({ content: GITHUB_DARK });
  else if (scheme === 'dark') await page.addStyleTag({ content: 'body{background:#0d1117}' });
  for (const name of MODULES) await page.addScriptTag({ path: path.join(H.EXT, 'ui', name + '.js') });
  return { ctx, page };
}

test('every module draws its part from the helper reply, in light and dark, and leaves screenshots', { skip }, async () => {
  const pw = loadPlaywright();
  const browser = await pw.chromium.launch({ executablePath: process.env.PRR_CHROME || pw.chromium.executablePath() });
  const parts = realParts();
  try {
    for (const scheme of ['light', 'dark']) {
      const { ctx, page } = await open(browser, scheme);
      for (const name of MODULES) {
        await page.evaluate(({ name, part }) => { document.getElementById('host').replaceChildren(); window.PRR_UI[name].mount(document.getElementById('host'), part); }, { name, part: parts[name] });
        const box = page.locator('#host .prr-part');
        assert.equal(await box.count(), 1, name);
        const file = path.join(SHOTS, name + '-' + scheme + '.png');
        await page.screenshot({ path: file, fullPage: true });
        assert.ok(fs.statSync(file).size > 3000, file);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        assert.ok(overflow <= 0, name + ' scrolls sideways by ' + overflow);
      }
      await ctx.close();
    }
  } finally {
    await browser.close();
  }
});

test('summary: a GitHub-coloured pill, the headline, the text and the counts', { skip }, async () => {
  const pw = loadPlaywright();
  const browser = await pw.chromium.launch({ executablePath: process.env.PRR_CHROME || pw.chromium.executablePath() });
  const parts = realParts();
  try {
    const { page } = await open(browser, 'light');
    await page.evaluate((part) => window.PRR_UI.summary.mount(document.getElementById('host'), part), parts.summary);
    assert.equal(await page.locator('.prr-pill').innerText(), 'Changes requested');
    assert.match(await page.locator('.prr-pill').getAttribute('class'), /prr-pill-warn/);
    assert.equal(await page.locator('.prr-strong').innerText(), 'Request changes suggested. 14 findings, 7 should fix');
    assert.match(await page.locator('.prr-summary').innerText(), /Still to fix: no tracking for opening a tool/);
    assert.deepEqual(await page.locator('.prr-count').allInnerTexts(), ['0\nBlocking', '7\nShould address', '2\nNitpick', '5\nQuestion']);
    assert.match(await page.locator('.prr-meta').first().innerText(), /By severity: Medium 7, Low 2, Not rated 5/);
    assert.match(await page.locator('.prr-meta code').innerText(), /^1234567$/);
    const pill = await page.locator('.prr-pill').evaluate((n) => { const s = getComputedStyle(n); return [s.color, s.backgroundColor]; });
    assert.notEqual(pill[0], 'rgb(31, 35, 40)', 'the pill has its own colour');
    // the words for the other two verdicts
    const words = await page.evaluate(() => ['Approve', 'Comment'].map((decision) => {
      const host = document.getElementById('host');
      window.PRR_UI.summary.mount(host, { decision, text: '', total: 0, tiers: {}, severities: {} });
      return host.querySelector('.prr-pill').textContent + '|' + host.querySelector('.prr-strong').textContent;
    }));
    assert.deepEqual(words, ['Approved|Approval suggested. No findings', 'Commented|Comment suggested. No findings']);
  } finally {
    await browser.close();
  }
});

test('checked: the rule groups, the filter that stops its keys, the tools and what was not checked', { skip }, async () => {
  const pw = loadPlaywright();
  const browser = await pw.chromium.launch({ executablePath: process.env.PRR_CHROME || pw.chromium.executablePath() });
  const parts = realParts();
  try {
    const { page } = await open(browser, 'light');
    await page.evaluate((part) => {
      window.PRR_UI.checked.mount(document.getElementById('host'), part);
      window.seenKeys = 0;
      document.addEventListener('keydown', () => { window.seenKeys += 1; });
    }, parts.checked);
    const heads = await page.locator('.prr-checked details > summary').allInnerTexts();
    assert.deepEqual(heads, ['Broken (5)', 'Ok (62)', 'Checked by a tool (1)', 'Not applicable (82)']);
    assert.equal(await page.locator('.prr-checked details[open]').count(), 1, 'only the broken group is open');
    const filter = page.getByLabel('Filter conventions');
    await filter.click();
    await page.keyboard.type('a');
    assert.equal(await page.evaluate(() => window.seenKeys), 0, 'a key typed in the filter does not reach the page');
    await filter.fill('guard');
    const shown = await page.locator('.prr-checked .prr-row:not([hidden])').count();
    assert.ok(shown > 0 && shown < 150, 'the filter narrows the rows: ' + shown);
    await filter.fill('zzzz-nothing');
    assert.equal(await page.locator('.prr-checked details:not([hidden])').count(), 0);
    await filter.fill('');
    assert.equal(await page.locator('.prr-checked details:not([hidden])').count(), 4);
    const text = await page.locator('.prr-checked').innerText();
    for (const word of ['Conventions checked', 'Tools and lint', 'eslint', 'Ran · Repository lint', 'Not checked', 'bun.lock', 'Lockfile, generated', 'Accessibility check', 'no UI files in the diff', '19 files of 20 changed were read.']) {
      assert.ok(text.includes(word), word);
    }
    assert.ok(!/ledger|rule file|cost|-check\b/i.test(text), 'plain words only');
    assert.equal(await page.locator('.prr-checked code').first().isVisible(), true, 'backtick spans are drawn as code');
    assert.ok(!(await page.locator('.prr-checked .prr-main').first().innerText()).includes('`'), 'no raw backticks');
  } finally {
    await browser.close();
  }
});

test('details: who read the change, the passes, and the token and time figures only when present', { skip }, async () => {
  const pw = loadPlaywright();
  const browser = await pw.chromium.launch({ executablePath: process.env.PRR_CHROME || pw.chromium.executablePath() });
  const parts = realParts();
  try {
    const { page } = await open(browser, 'light');
    await page.evaluate((part) => window.PRR_UI.details.mount(document.getElementById('host'), part), parts.details);
    const text = await page.locator('.prr-details').innerText();
    for (const word of ['Read by', '5 reviewers', '6 agents ran', 'Pipeline', 'standard', 'Split into', 'Conventions check', '2 passes', 'General check', 'Final check', 'Did not run', 'Visual check']) {
      assert.ok(text.includes(word), word);
    }
    assert.ok(!/Tokens|Time/.test(text), 'no token or time line when the review has none');
    assert.ok(!/-check\b/.test(text), 'pass names are in plain words');
    const withFacts = { ...parts.details, tokens: { input: 1200, output: 300, total: 1500 }, seconds: 252 };
    await page.evaluate((part) => window.PRR_UI.details.mount(document.getElementById('host'), part), withFacts);
    const more = await page.locator('.prr-details').innerText();
    for (const word of ['Tokens', '1,500 in total, 1,200 in, 300 out', 'Time', '4 min 12 s']) assert.ok(more.includes(word), word);
  } finally {
    await browser.close();
  }
});

test('untrusted text stays text, and mount and unmount leave one clean copy', { skip }, async () => {
  const pw = loadPlaywright();
  const browser = await pw.chromium.launch({ executablePath: process.env.PRR_CHROME || pw.chromium.executablePath() });
  try {
    const { page } = await open(browser, 'light');
    const evil = '<img src=x onerror="window.pwned=1"><script>window.pwned=2</script>';
    const found = await page.evaluate((evil) => {
      const host = document.getElementById('host');
      const mark = (n) => n.cloneNode(true);
      window.PRR_UI.summary.mount(host, { decision: 'Request changes', text: evil, total: 1, tiers: { fix: 1 }, severities: { [evil]: 1 }, title: evil, head_sha: 'abcdef1234567' });
      window.PRR_UI.checked.mount(host, { conventions: { rules: 1, ok: 0, broken: 1, not_applicable: 0 }, rules: [{ section: evil, number: evil, title: evil, status: 'broken', summary: evil }],
        tools: [{ name: evil, tier: evil, status: 'failed', reason: evil }], files_not_read: [{ path: evil, reason: evil }], checks_not_run: [{ type: evil, reason: evil }], left_out: [{ subject: evil, reason: evil }], notes: [evil] });
      window.PRR_UI.details.mount(host, { pipeline: evil, passes: [{ type: evil, times: 1, usable: 1, files: 1, kept: 1, removed: 0 }], not_run: [{ type: evil, reason: evil }], removed: [{ item: evil, reason: evil }], features_off: [evil] });
      return { imgs: host.querySelectorAll('img').length, scripts: host.querySelectorAll('script').length, pwned: window.pwned || 0, parts: host.querySelectorAll('.prr-part').length, mark: !!mark };
    }, evil);
    assert.deepEqual({ imgs: found.imgs, scripts: found.scripts, pwned: found.pwned }, { imgs: 0, scripts: 0, pwned: 0 });
    assert.equal(found.parts, 3);
    const left = await page.evaluate(() => {
      Object.values(window.PRR_UI).forEach((m) => { m.mount(document.getElementById('host'), null); m.unmount(); });
      return document.querySelectorAll('.prr-part').length;
    });
    assert.equal(left, 0);
    const twice = await page.evaluate(() => {
      const host = document.getElementById('host');
      window.PRR_UI.summary.mount(host, { decision: 'Comment', total: 0 });
      window.PRR_UI.summary.mount(host, { decision: 'Approve', total: 0 });
      return [host.querySelectorAll('.prr-summary').length, host.querySelector('.prr-pill').textContent];
    });
    assert.deepEqual(twice, [1, 'Approved']);
    const empties = await page.evaluate(() => Object.keys(window.PRR_UI).map((name) => {
      const host = document.getElementById('host');
      window.PRR_UI[name].mount(host, {});
      return host.querySelector('.prr-empty') ? host.querySelector('.prr-empty').textContent : '';
    }));
    assert.ok(empties.every((t) => t.length > 10), JSON.stringify(empties));
  } finally {
    await browser.close();
  }
});

test('theme: GitHub variables win when present, built-in light and dark values otherwise, and a phone width holds', { skip }, async () => {
  const pw = loadPlaywright();
  const browser = await pw.chromium.launch({ executablePath: process.env.PRR_CHROME || pw.chromium.executablePath() });
  const parts = realParts();
  try {
    const colours = {};
    for (const [label, scheme, tokens] of [['light', 'light', false], ['dark', 'dark', false], ['github-dark', 'light', true]]) {
      const { page, ctx } = await open(browser, scheme, { githubTokens: tokens });
      await page.evaluate((part) => window.PRR_UI.summary.mount(document.getElementById('host'), part), parts.summary);
      colours[label] = await page.locator('.prr-summary').evaluate((n) => getComputedStyle(n).color);
      await ctx.close();
    }
    assert.equal(colours.light, 'rgb(31, 35, 40)');
    assert.equal(colours.dark, 'rgb(240, 246, 252)');
    assert.equal(colours['github-dark'], 'rgb(240, 246, 252)', 'GitHub variables are used when the page has them');
    for (const width of [320, 390]) {
      const { page, ctx } = await open(browser, 'light', { width, height: 800 });
      for (const name of MODULES) {
        await page.evaluate(({ name, part }) => { document.getElementById('host').replaceChildren(); window.PRR_UI[name].mount(document.getElementById('host'), part); }, { name, part: parts[name] });
        const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        assert.ok(over <= 0, name + ' at ' + width + ' scrolls sideways by ' + over);
      }
      if (width === 390) await page.screenshot({ path: path.join(SHOTS, 'phone-details-light.png'), fullPage: true });
      await ctx.close();
    }
  } finally {
    await browser.close();
  }
});
