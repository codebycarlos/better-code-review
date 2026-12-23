// Specs for the review bar above the first diff and the group chips on the file headers, run on the page GitHub draws (tests/fixtures/capture-react-files-viewed.html).
// A stand-in answers for the helper, and a spec presses a Viewed button by setting its attribute, since the capture holds none pressed.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { execSync } = require('node:child_process');
const tmp = require('./tmp.js');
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
const PR = 'https://github.com/acme/widgets/pull/42';
const URL = PR + '/changes';
const HOST = '.prr-bar-host';
const BASE = 'a'.repeat(40), FIRST = 'b'.repeat(40), REVIEWED = 'c'.repeat(40), LATER = 'd'.repeat(40), HEAD = 'e'.repeat(40), ELSEWHERE = 'f'.repeat(40);
const sha = (p) => crypto.createHash('sha256').update(p).digest('hex');
const FILES = Array.from({ length: 20 }, (_, i) => 'src/file-' + (i + 2) + '.ts');
const ROLE_ENDS = [[4, 'Logic'], [7, 'Types'], [11, 'Setup'], [18, 'Tests'], [19, 'Config'], [20, 'Lockfile']];
const roleOf = (i) => ROLE_ENDS.find(([end]) => i < end)[1];
const TIERS = ['blocks', 'blocks', 'fix', 'fix', 'fix', 'fix', 'fix', 'fix', 'nitpick', 'nitpick', 'nitpick', 'nitpick', 'nitpick'];
const CONFIG_FILE = FILES[18], FIRST_TEST = FILES[11];

const PART = () => ({
  story: 'The tab switch event is now counted once per switch.',
  reading: [], chapters: [], detailed: null,
  changes: [{ what: 'Tab switch count', before: 'Counted on load.', after: 'Counted once per switch.' }],
  surprises: [],
  untested: ['src/file-4.ts'],
  declined: [{ subject: 'Event names', reason: 'Owned by the analytics team.', category: 'scope' }],
  unplaced: [],
  head_sha: REVIEWED, base_sha: BASE,
  files: FILES.map((p, i) => ({ path: p, role: roleOf(i), note: 'Note for ' + p, status: 'modified', added: 1, removed: 0 }))
});
const FINDINGS = () => TIERS.map((tier, i) => ({ id: 'f' + (i + 1), rank: i + 1, path: FILES[i % 5], line: 10 + i, start_line: null, side: 'RIGHT', tier, severity: '',
  headline: 'Headline ' + (i + 1), body: 'Body ' + (i + 1), quote: '', convention: '', rule_title: '' }));
const pageData = (head, commits) => ({ payload: { pullRequestsChangesRoute: { commits: commits.map((oid) => ({ oid })), comparison: { fullDiff: { headOid: head, baseOid: BASE } }, diffSummaries: FILES.map((p) => ({ path: p })) } } });
const BEHIND = pageData(HEAD, [FIRST, REVIEWED, LATER, HEAD]);
const withData = (html, data) => html.replace('</body>', '<script type="application/json" data-target="react-app.embeddedData">' + JSON.stringify(data) + '</script></body>');
const CAPTURE = () => H.fixture('capture-react-files-viewed.html');
const CLASSIC = () => H.fixture('classic-files-header.html');
const CLASSIC_PATH = 'packages/vite/src/node/plugins/asset.ts';

function installStub(fx) {
  self.__fx = fx;
  self.__calls = [];
  chrome.runtime.sendNativeMessage = (_name, msg, cb) => {
    const f = self.__fx;
    self.__calls.push(msg.op);
    const ok = (extra) => Object.assign({ v: 2, ok: true }, JSON.parse(JSON.stringify(extra)));
    const rev = { id: 'rev-1', key: 'k', head_sha: f.reviewHead, title: 'T' };
    const row = { id: 'rev-1', owner: 'acme', repo: 'widgets', pr: '42', head_sha: f.reviewHead, created_at: '2026-12-20T10:00:00Z', findings: f.findings.length };
    const page = () => {
      const at = Number(msg.offset);
      const rows = f.part.files.slice(at, at + f.pageSize);
      const end = at + rows.length;
      const data = at === 0 ? Object.assign({}, f.part, { files: rows }) : { files: rows };
      return ok({ review: rev, part: msg.part, data, rows_key: 'files', next: end < f.part.files.length ? end : null, total: f.part.files.length });
    };
    const replies = {
      list_reviews: () => ok(f.none ? { reviews: [], pick: '' } : { reviews: [row], pick: 'rev-1' }),
      get_review: () => ok({ review: rev, verdict: { decision: 'Request changes', counts: {} }, findings: f.findings, next: null, total: f.findings.length, skipped: 0 }),
      pending_comments: () => ok({ key: 'k', others: [], unavailable: f.unread ?? '', comments: f.findings.filter((x) => !(f.deleted ?? []).includes(x.id)).map((x, i) => ({ finding: x.id, comment_id: i + 1, comment_node_id: 'n' + i, path: x.path, line: x.line, body: f.bodies ? 'Edited on GitHub: ' + x.id + ' <!-- pr-review:1 review=rev-1 finding=' + x.id + ' -->' : undefined })) }),
      get_part: page,
      settings: () => ok({ features: [] }),
      prompt_text: () => ok({ text: 'Fix ' + msg.finding_id })
    };
    const make = replies[msg.op];
    const reply = make ? make() : { v: 2, ok: false, state: 'bad-op', detail: msg.op };
    setTimeout(() => cb(reply), 5);
  };
}

async function session(shape, options) {
  const given = options ?? {};
  const ext = H.copyExtension({ asShipped: given.asShipped === true });
  const ctx = await pw.chromium.launchPersistentContext(tmp.mk('prr-profile-'), {
    executablePath: chromePath, headless: false, colorScheme: given.scheme ?? 'light', viewport: { width: 1280, height: 900 },
    args: ['--headless=new', '--disable-extensions-except=' + ext, '--load-extension=' + ext]
  });
  if (!ctx.serviceWorkers().length) await ctx.waitForEvent('serviceworker', { timeout: 15000 });
  const worker = ctx.serviceWorkers()[0];
  const fx = { none: false, reviewHead: REVIEWED, part: PART(), findings: FINDINGS(), pageSize: 8 };
  if (shape) shape(fx);
  await worker.evaluate(installStub, fx);
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'https://github.com' }).catch(() => {});
  const page = await H.open(ctx, given.url ?? URL, given.html ?? withData(CAPTURE(), BEHIND));
  if (given.state === 'preview') await page.waitForFunction(() => document.documentElement.dataset.prrState === 'preview-layout', null, { timeout: 10000 });
  else await page.waitForFunction((want) => document.documentElement.dataset.prrBarState === want, given.state ?? 'shown', { timeout: 10000 });
  return { ctx, worker, page };
}

const hosts = (s) => s.page.locator(HOST).count();
const part = (s, name) => s.page.locator(HOST + ' [data-part="' + name + '"]');
const partText = async (s, name) => ((await part(s, name).count()) ? part(s, name).innerText() : null);
const next = (s) => s.page.locator(HOST + ' button.next');
const toggle = (s) => s.page.locator(HOST + ' button.toggle');
const until = (s, fn, arg) => s.page.waitForFunction(fn, arg, { timeout: 10000 });
const viewedIs = (s, text) => until(s, ([host, want]) => document.querySelector(host).shadowRoot.querySelector('[data-part="viewed"]')?.textContent === want, [HOST, text]);

function press(hashes) {
  hashes.forEach((hash) => {
    const button = document.querySelector('#diff-' + hash + ' button[aria-label$="Viewed"]');
    button.setAttribute('aria-pressed', 'true');
    button.setAttribute('aria-label', 'Viewed');
  });
}
const pressFiles = (s, files) => s.page.evaluate(press, files.map(sha));
const here = (s) => s.page.evaluate(() => ({ path: location.pathname, hash: location.hash, focus: document.activeElement?.getAttribute('href') ?? '' }));

async function shoot(s, name, mode) {
  if (!SHOTS) return;
  await s.page.evaluate((theme) => {
    document.documentElement.setAttribute('data-color-mode', theme);
    const style = document.getElementById('shot-style') ?? document.head.appendChild(Object.assign(document.createElement('style'), { id: 'shot-style' }));
    style.textContent = 'body{margin:0;padding:16px;font:14px -apple-system,Segoe UI,sans-serif;background:' + (theme === 'dark' ? '#0d1117' : '#fff') + ';color:' + (theme === 'dark' ? '#f0f6fc' : '#1f2328') + '}';
  }, mode);
  await s.page.waitForTimeout(150);
  fs.mkdirSync(SHOTS, { recursive: true });
  await s.page.locator(HOST).screenshot({ path: path.join(SHOTS, 'bar-' + name + '-' + mode + '.png') });
}

test('the bar is drawn once, right above the list of diffs, as one folded line with the review in it', { skip }, async () => {
  const s = await session();
  try {
    assert.equal(await hosts(s), 1);
    const where = await s.page.evaluate((host) => {
      const bar = document.querySelector(host), header = document.querySelector('div[data-diff-header-wrapper]');
      return { next: bar.nextElementSibling.getAttribute('data-testid'), above: bar.getBoundingClientRect().bottom <= header.getBoundingClientRect().top, height: bar.getBoundingClientRect().height };
    }, HOST);
    assert.equal(where.next, 'progressive-diffs-list', 'the bar is the element before the list of diffs');
    assert.ok(where.above, 'the first file header starts below the bar');
    assert.ok(where.height >= 32, 'folded height ' + where.height);
    assert.ok(where.height <= 40, 'folded height ' + where.height);
    assert.equal(await toggle(s).innerText(), 'AI review');
    assert.equal(await toggle(s).getAttribute('aria-expanded'), 'false');
    assert.equal(await s.page.locator(HOST + ' .panel').isVisible(), false);
    assert.equal(await partText(s, 'comments'), '13 comments (2 Blocking, 6 Should address, 5 Nitpick)');
    assert.equal(await partText(s, 'reviewed'), 'reviewed at ccccccc, 2 commits behind');
    assert.equal(await part(s, 'compare').locator('a').getAttribute('href'), '/acme/widgets/compare/' + REVIEWED + '..' + HEAD);
    assert.equal(await part(s, 'compare').innerText(), 'See what changed');
    assert.equal(await partText(s, 'viewed'), '0 of 20 files viewed');
    assert.equal(await next(s).innerText(), 'Next unviewed file');
    assert.equal(await next(s).isDisabled(), false);
    await shoot(s, 'folded', 'light');
    await shoot(s, 'folded', 'dark');
  } finally { await s.ctx.close(); }
});

test('the built extension keeps the bar in a closed shadow root', { skip }, async () => {
  const s = await session(null, { asShipped: true });
  try {
    assert.equal(await hosts(s), 1);
    assert.equal(await s.page.evaluate((host) => document.querySelector(host).shadowRoot, HOST), null);
    assert.equal(await s.page.evaluate((host) => document.querySelector(host).textContent, HOST), '', 'no review text sits in the page itself');
  } finally { await s.ctx.close(); }
});

test('a redraw by GitHub leaves one bar above the new list, still open', { skip }, async () => {
  const s = await session();
  try {
    await toggle(s).click();
    await s.page.evaluate((host) => document.querySelector(host).remove(), HOST);
    await until(s, (host) => document.querySelectorAll(host).length === 1, HOST);
    await s.page.evaluate(() => { const list = document.querySelector('[data-testid="progressive-diffs-list"]'); list.replaceWith(list.cloneNode(true)); });
    await until(s, (host) => document.querySelector(host)?.nextElementSibling?.getAttribute('data-testid') === 'progressive-diffs-list', HOST);
    await until(s, () => document.querySelectorAll('[data-prr-chip="group"]').length === 20);
    await s.page.waitForTimeout(500);
    assert.equal(await hosts(s), 1);
    assert.equal(await toggle(s).getAttribute('aria-expanded'), 'true');
    assert.equal(await partText(s, 'viewed'), '0 of 20 files viewed');
    assert.equal(await s.page.locator('[data-prr-chip="group"]').count(), 20, 'the group chips came back on the new headers');
  } finally { await s.ctx.close(); }
});

test('the viewed count is the number of pressed Viewed buttons, read and never clicked', { skip }, async () => {
  const s = await session();
  try {
    await s.page.evaluate(() => {
      window.__viewedClicks = 0;
      document.addEventListener('click', (e) => { if (e.target.closest('button[aria-label$="Viewed"]')) window.__viewedClicks += 1; }, true);
    });
    await pressFiles(s, FILES.slice(0, 6));
    await viewedIs(s, '6 of 20 files viewed');
    assert.equal(await s.page.evaluate(() => document.documentElement.dataset.prrBarViewed), '6/20');
    await toggle(s).click();
    const groups = await s.page.locator(HOST + ' .groups > li .gh').allInnerTexts();
    assert.equal(groups[0].replace(/\s+/g, ' '), '1. Logic 4 of 4 viewed · 2 Blocking, 5 Should address, 4 Nitpick');
    assert.equal(groups[1].replace(/\s+/g, ' '), '2. Types 2 of 3 viewed · 1 Should address, 1 Nitpick');
    await next(s).click();
    await pressFiles(s, FILES.slice(6));
    await viewedIs(s, '20 of 20 files viewed');
    assert.equal(await s.page.evaluate(() => window.__viewedClicks), 0, 'no Viewed button was clicked');
    assert.equal(await s.page.locator('button[aria-label$="Viewed"][aria-pressed="true"]').count(), 20);
  } finally { await s.ctx.close(); }
});

test('the viewed part is left out when a file header has no Viewed button, and when GitHub has drawn fewer files than it counts', { skip }, async () => {
  const s = await session();
  try {
    assert.equal(await partText(s, 'viewed'), '0 of 20 files viewed');
    await s.page.evaluate((hash) => document.querySelector('#diff-' + hash + ' button[aria-label$="Viewed"]').remove(), sha(FILES[3]));
    await until(s, (host) => !document.querySelector(host).shadowRoot.querySelector('[data-part="viewed"]'), HOST);
    assert.equal(await s.page.evaluate(() => document.documentElement.dataset.prrBarViewed), undefined);
    assert.equal(await partText(s, 'comments'), '13 comments (2 Blocking, 6 Should address, 5 Nitpick)', 'the rest of the line stays');
    await toggle(s).click();
    assert.doesNotMatch((await s.page.locator(HOST + ' .groups').innerText()), /viewed/i, 'no group claims a count either');
  } finally { await s.ctx.close(); }
  const fewer = await session();
  try {
    await fewer.page.evaluate((hash) => document.querySelector('#diff-' + hash).parentElement.remove(), sha(FILES[19]));
    await until(fewer, (host) => !document.querySelector(host).shadowRoot.querySelector('[data-part="viewed"]'), HOST);
    assert.equal(await fewer.page.locator('div[data-diff-header-wrapper] button[aria-label$="Viewed"]').count(), 19, 'every header left has its button, and the count is still withheld');
  } finally { await fewer.ctx.close(); }
});

test('Next unviewed file goes to the next unpressed file in group order, moves focus to its link and never leaves the page', { skip }, async () => {
  const s = await session();
  try {
    await pressFiles(s, FILES.slice(0, 11));
    await viewedIs(s, '11 of 20 files viewed');
    await next(s).click();
    await until(s, (hash) => location.hash === '#diff-' + hash, sha(CONFIG_FILE));
    await until(s, (hash) => document.activeElement?.getAttribute('href') === '#diff-' + hash, sha(CONFIG_FILE));
    assert.equal((await here(s)).path, '/acme/widgets/pull/42/changes');
    const top = await s.page.evaluate((hash) => document.getElementById('diff-' + hash).getBoundingClientRect().top, sha(CONFIG_FILE));
    assert.ok(top >= -1, 'the file is on screen: ' + top);
    assert.ok(top < 900, 'the file is on screen: ' + top);
    await next(s).click();
    await until(s, (hash) => document.activeElement?.getAttribute('href') === '#diff-' + hash, sha(FIRST_TEST));
    assert.equal((await here(s)).hash, '#diff-' + sha(FIRST_TEST), 'the Config group comes before Tests, so its file came first');
    await pressFiles(s, FILES.slice(11));
    await viewedIs(s, '20 of 20 files viewed');
    assert.equal(await next(s).innerText(), 'All files viewed');
    assert.equal(await next(s).isDisabled(), true);
  } finally { await s.ctx.close(); }
});

test('the disclosure opens the groups in reading order, with file rows that go to GitHub\'s own anchors, the Not checked lines and what users see', { skip }, async () => {
  const s = await session((fx) => { fx.part.reading = [{ path: FILES[7], title: 'Setup first', text: '', advice: 'read' }]; });
  try {
    await toggle(s).click();
    assert.equal(await toggle(s).getAttribute('aria-expanded'), 'true');
    const names = await s.page.locator(HOST + ' .groups .gn').allInnerTexts();
    assert.deepEqual(names, ['1. Setup', '2. Logic', '3. Types', '4. Config', '5. Tests', '6. Lockfile'], 'the group the reading order names first leads, the rest keep the fixed order');
    assert.equal(await s.page.locator(HOST + ' .groups > li').nth(1).locator('.why').innerText(), 'The behaviour changes in these files.');
    const rows = s.page.locator(HOST + ' .groups > li').nth(1).locator('.files li');
    assert.equal(await rows.count(), 4);
    assert.equal(await rows.first().locator('a').getAttribute('href'), '#diff-' + sha(FILES[0]));
    assert.equal((await rows.first().innerText()).replace(/\s+/g, ' '), 'src/file-2.ts 1 Blocking, 1 Should address, 1 Nitpick');
    await rows.nth(2).locator('a').click();
    await until(s, (hash) => location.hash === '#diff-' + hash, sha(FILES[2]));
    assert.equal((await here(s)).path, '/acme/widgets/pull/42/changes');
    assert.equal(await s.page.locator(HOST + ' [data-section="not-checked"]').innerText(), 'Not checked\nNo changed test names src/file-4.ts\nEvent names: Owned by the analytics team.');
    assert.equal(await s.page.locator(HOST + ' [data-section="changes"]').innerText(), 'What users will see\nTab switch count: Counted once per switch.');
    await shoot(s, 'open', 'light');
    await shoot(s, 'open', 'dark');
    await toggle(s).press('Enter');
    assert.equal(await toggle(s).getAttribute('aria-expanded'), 'false');
  } finally { await s.ctx.close(); }
});

test('the review\'s own chapters are the groups when it has them, with the files no chapter names last', { skip }, async () => {
  const chapters = [
    { kind: 'topic', id: 'c1', title: 'Count the switch', text: 'The counter itself.', why: 'Start here: the behaviour changes.', files: FILES.slice(0, 3) },
    { kind: 'commit', id: 'x', title: 'chore', text: '', files: FILES.slice(3, 5) },
    { kind: 'topic', id: 'c2', title: 'Report it', text: 'Sends the count.', why: '', files: FILES.slice(3, 9) }
  ];
  const s = await session((fx) => { fx.part.chapters = chapters; });
  try {
    await toggle(s).click();
    assert.deepEqual(await s.page.locator(HOST + ' .groups .gn').allInnerTexts(), ['1. Count the switch', '2. Report it', '3. Other files']);
    assert.deepEqual(await s.page.locator(HOST + ' .groups .why').allInnerTexts(), ['Start here: the behaviour changes.', 'Sends the count.', 'Files the review put in no chapter.']);
    const chip = s.page.locator('#diff-' + sha(FILES[4]) + ' [data-prr-chip="group"]');
    assert.equal(await chip.innerText(), '2 of 6 · Report it');
    assert.equal(await chip.getAttribute('title'), 'Sends the count.');
  } finally { await s.ctx.close(); }
});

test('each file header gets one chip with its place in its group, and the why of the group as its title', { skip }, async () => {
  const s = await session();
  try {
    await until(s, () => document.querySelectorAll('[data-prr-chip="group"]').length === 20);
    const chips = await s.page.evaluate(() => Array.from(document.querySelectorAll('div[data-diff-header-wrapper]')).map((header) => Array.from(header.querySelectorAll('[data-prr-chip="group"]')).map((c) => c.textContent + ' | ' + c.title)));
    assert.equal(chips.every((own) => own.length === 1), true, 'one chip per header');
    assert.equal(chips[1][0], '2 of 4 · Logic | The behaviour changes in these files.');
    assert.equal(chips[19][0], '1 of 1 · Lockfile | A generated lockfile.');
    assert.equal(await s.page.evaluate(() => document.querySelectorAll('[class*="file-tree"] [data-prr-chip], [role="tree"] [data-prr-chip]').length), 0, 'nothing in the file tree');
    assert.equal(await s.page.locator('[data-prr-chip="group"]').first().getAttribute('aria-description'), 'The behaviour changes in these files.');
    assert.equal(await s.page.evaluate(() => document.documentElement.dataset.prrGroupChips), '20');
  } finally { await s.ctx.close(); }
});

test('a review with no file roles and no chapters has no groups and no chips, and the bar still counts', { skip }, async () => {
  const s = await session((fx) => { fx.part.files = []; });
  try {
    assert.equal(await partText(s, 'comments'), '13 comments (2 Blocking, 6 Should address, 5 Nitpick)');
    assert.equal(await partText(s, 'viewed'), '0 of 20 files viewed');
    assert.equal(await s.page.locator('[data-prr-chip="group"]').count(), 0);
    await toggle(s).click();
    assert.equal(await s.page.locator(HOST + ' .groups').count(), 0);
    await pressFiles(s, FILES.slice(0, 2));
    await viewedIs(s, '2 of 20 files viewed');
    await next(s).click();
    await until(s, (hash) => location.hash === '#diff-' + hash, sha(FILES[2]));
  } finally { await s.ctx.close(); }
});

test('Copy prompt to address for all copies one prompt that holds every finding, in group order', { skip }, async () => {
  const s = await session();
  try {
    await toggle(s).click();
    const copy = s.page.locator(HOST + ' button.copy');
    assert.equal(await copy.innerText(), 'Copy prompt to address for all');
    await copy.click();
    await until(s, (host) => document.querySelector(host).shadowRoot.querySelector('[role=status]').textContent === 'Prompt for 13 comments copied', HOST);
    const text = await s.page.evaluate(() => navigator.clipboard.readText());
    const pieces = text.split('\n\n---\n\n');
    assert.equal(pieces.length, 13);
    assert.deepEqual(pieces.slice(0, 4), ['Fix f1', 'Fix f6', 'Fix f11', 'Fix f2'], 'the first file\'s findings lead');
    assert.equal((await s.worker.evaluate(() => self.__calls)).filter((op) => op === 'prompt_text').length, 13);
  } finally { await s.ctx.close(); }
});

test('Copy prompt to address for all is built from the comments on GitHub now: edited words, deleted comments left out, no hidden mark', { skip }, async () => {
  const s = await session((fx) => { fx.bodies = true; fx.deleted = ['f1']; });
  try {
    await toggle(s).click();
    await s.page.locator(HOST + ' button.copy').click();
    await until(s, (host) => document.querySelector(host).shadowRoot.querySelector('[role=status]').textContent === 'Prompt for 12 comments copied', HOST);
    const text = await s.page.evaluate(() => navigator.clipboard.readText());
    assert.match(text, /Edited on GitHub: f6/);
    assert.doesNotMatch(text, /Edited on GitHub: f1\n|pr-review:/);
  } finally { await s.ctx.close(); }
});

test('Copy prompt to address for all says when GitHub cannot be read, and copies nothing', { skip }, async () => {
  const s = await session((fx) => { fx.unread = 'github'; });
  try {
    await toggle(s).click();
    await s.page.locator(HOST + ' button.copy').click();
    await until(s, (host) => document.querySelector(host).shadowRoot.querySelector('[role=status]').textContent === 'Could not read your comments from GitHub', HOST);
  } finally { await s.ctx.close(); }
});

test('a review of the page\'s own head has no link, and a review of a commit the page does not list says so without a number', { skip }, async () => {
  const same = await session(null, { html: withData(CAPTURE(), pageData(REVIEWED, [FIRST, REVIEWED])) });
  try {
    assert.equal(await partText(same, 'reviewed'), 'reviewed at ccccccc');
    assert.equal(await part(same, 'compare').count(), 0);
  } finally { await same.ctx.close(); }
  const unknown = await session((fx) => { fx.reviewHead = ELSEWHERE; });
  try {
    assert.equal(await partText(unknown, 'reviewed'), 'reviewed an earlier version (fffffff)');
    assert.equal(await part(unknown, 'compare').locator('a').getAttribute('href'), '/acme/widgets/compare/' + ELSEWHERE + '..' + HEAD);
  } finally { await unknown.ctx.close(); }
  const silent = await session(null, { html: CAPTURE() });
  try {
    assert.equal(await partText(silent, 'reviewed'), 'reviewed at ccccccc', 'a page that does not state its head gets no claim about being behind');
    assert.equal(await partText(silent, 'viewed'), '0 of 20 files viewed', 'GitHub\'s own counter gives the total');
  } finally { await silent.ctx.close(); }
});

test('nothing is drawn on GitHub\'s preview layout, with no review, away from Files changed', { skip }, async () => {
  const preview = await session(null, { html: H.fixture('preview-conversation.html'), state: 'preview' });
  try {
    assert.equal(await hosts(preview), 0);
    assert.equal(await preview.page.evaluate(() => document.documentElement.dataset.prrState), 'preview-layout');
  } finally { await preview.ctx.close(); }
  const none = await session((fx) => { fx.none = true; }, { state: 'no-review' });
  try {
    assert.equal(await hosts(none), 0);
    assert.equal(await none.page.locator('[data-prr-chip="group"]').count(), 0);
  } finally { await none.ctx.close(); }
  const conversation = await session(null, { url: PR, html: H.fixture('walkthrough-conversation.html'), state: 'idle' });
  try {
    assert.equal(await hosts(conversation), 0);
  } finally { await conversation.ctx.close(); }
});

test('the classic Files changed page: the bar sits above the diffs, and reads the Viewed checkbox', { skip }, async () => {
  const one = (fx) => { fx.part.files = [{ path: CLASSIC_PATH, role: 'Logic', note: '' }]; fx.findings = fx.findings.slice(0, 2).map((f) => Object.assign(f, { path: CLASSIC_PATH })); };
  const s = await session(one, { html: CLASSIC().replaceAll('0 / 20', '0 / 1') });
  try {
    assert.equal(await hosts(s), 1);
    assert.equal(await s.page.evaluate((host) => document.querySelector(host).nextElementSibling.className, HOST), 'js-diff-progressive-container');
    assert.equal(await partText(s, 'comments'), '2 comments (2 Blocking)');
    assert.equal(await partText(s, 'viewed'), '0 of 1 file viewed');
    assert.equal(await s.page.locator('.file-header [data-prr-chip="group"]').innerText(), '1 of 1 · Logic');
    await s.page.evaluate(() => { const box = document.querySelector('input.js-reviewed-checkbox'); box.checked = true; box.dispatchEvent(new Event('change', { bubbles: true })); });
    await viewedIs(s, '1 of 1 file viewed');
    assert.equal(await next(s).innerText(), 'All files viewed');
  } finally { await s.ctx.close(); }
  const cut = await session(one, { html: CLASSIC() });
  try {
    assert.equal(await hosts(cut), 1);
    assert.equal(await partText(cut, 'viewed'), null, 'GitHub counts 20 files and the page holds one header, so no count is shown');
  } finally { await cut.ctx.close(); }
});
