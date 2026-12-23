// Specs for the Walkthrough block under the description on the Conversation page, run against a stand-in helper.
// Nothing here can bill: no claude, no gh, no GitHub. PRR_PLAYWRIGHT and PRR_CHROME choose the packages, PRR_SHOTS a folder for screenshots.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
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
const URL = 'https://github.com/acme/widgets/pull/42';
const HEAD = 'c'.repeat(40);
const OTHER = 'd'.repeat(40);
const BLOCK = '.prr-wt-host';
const sha = (p) => crypto.createHash('sha256').update(p).digest('hex');

const PART = () => ({
  story: 'The tab switch event is now counted once per switch. `track` sends it.',
  reading: [
    { path: 'src/track.ts', title: '`track`', text: '`track` sends the event.', advice: '' },
    { path: 'src/tab.ts', title: 'Tab', text: 'Calls it on each switch.', advice: 'skim' },
    { path: '', title: 'No file', text: 'A step with no file.', advice: '' }
  ],
  chapters: [
    { kind: 'commit', title: 'feat: count tab switches', text: 'Adds the counter.', sha: 'ccccccc', files: ['src/track.ts', 'src/tab.ts'] },
    { kind: 'commit', title: 'test: cover it', text: '', sha: 'eeeeeee', files: ['test/track.test.ts'] }
  ],
  detailed: {
    changes: [{ file: 'src/track.ts', line: 12, kind: 'rename', before: 'sent on load', after: 'sent per switch' }],
    criteria: [{ text: 'Counts a switch', status: 'Met', reason: 'In `track`.', files: ['src/track.ts'] }]
  },
  head_sha: HEAD
});

// the stand-in helper in the service worker: what the page asks, and what comes back
function installStub(fx) {
  self.__fx = fx;
  self.__calls = [];
  chrome.runtime.sendNativeMessage = (_name, msg, cb) => {
    const f = self.__fx;
    self.__calls.push({ op: msg.op, caller: msg.caller });
    const ok = (extra) => Object.assign({ v: 2, ok: true }, JSON.parse(JSON.stringify(extra)));
    let reply;
    if (msg.op === 'list_reviews') reply = f.none ? ok({ reviews: [], pick: '' }) : ok({ pick: 'rev-1', reviews: [{ id: 'rev-1', owner: 'acme', repo: 'widgets', pr: '42', head_sha: f.reviewHead, created_at: '2026-12-20T10:00:00Z', findings: 0 }] });
    else if (msg.op === 'get_review') reply = ok({ review: { id: 'rev-1', key: 'k', head_sha: f.reviewHead, title: 'T' }, verdict: { decision: 'Comment', counts: {} }, findings: [], next: null, total: 0, skipped: 0 });
    else if (msg.op === 'pending_comments') reply = ok({ key: 'k', comments: [], unavailable: '' });
    else if (msg.op === 'get_part') reply = ok({ review: { id: 'rev-1', key: 'k', head_sha: f.reviewHead }, part: msg.part, data: f.part, rows_key: null, next: null, total: 0 });
    else if (msg.op === 'settings') reply = f.settingsDown ? { v: 2, ok: false, state: 'not-allowed', detail: 'no' } : ok({ features: [{ key: 'detailed_walkthrough', value: f.detailed }] });
    else reply = { v: 2, ok: false, state: 'bad-op', detail: msg.op };
    setTimeout(() => cb(reply), 5);
  };
}

async function session(scheme, shape, options) {
  const given = options ?? {};
  const profile = tmp.mk('prr-profile-');
  const ext = H.copyExtension({ asShipped: given.asShipped === true });
  const ctx = await pw.chromium.launchPersistentContext(profile, {
    executablePath: chromePath, headless: false, colorScheme: scheme, viewport: { width: 1000, height: 800 },
    args: ['--headless=new', '--disable-extensions-except=' + ext, '--load-extension=' + ext]
  });
  if (!ctx.serviceWorkers().length) await ctx.waitForEvent('serviceworker', { timeout: 15000 });
  const worker = ctx.serviceWorkers()[0];
  const fx = { none: false, reviewHead: HEAD, part: PART(), detailed: false, settingsDown: false };
  if (shape) shape(fx);
  await worker.evaluate(installStub, fx);
  const page = await H.open(ctx, given.url ?? URL, given.html ?? H.fixture('walkthrough-conversation.html'));
  await page.waitForFunction(() => document.documentElement.dataset.prrWalkthroughState, null, { timeout: 10000 });
  await page.waitForTimeout(300);
  return { ctx, worker, page };
}

const state = (s) => s.page.evaluate(() => document.documentElement.dataset.prrWalkthroughState);
const hosts = (s) => s.page.locator(BLOCK).count();
const outer = (s) => s.page.locator(BLOCK + ' details.w');
const inner = (s) => s.page.locator(BLOCK + ' details.inner');

async function shoot(s, name, theme) {
  await s.page.evaluate((mode) => {
    document.documentElement.setAttribute('data-color-mode', mode);
    const style = document.getElementById('shot-style') ?? document.head.appendChild(Object.assign(document.createElement('style'), { id: 'shot-style' }));
    style.textContent = 'body{margin:0;padding:16px;background:' + (mode === 'dark' ? '#0d1117' : '#fff') + ';color:' + (mode === 'dark' ? '#f0f6fc' : '#1f2328') + ';font:14px -apple-system,Segoe UI,sans-serif}#partial-discussion-sidebar,nav,details#review-changes-modal{display:none}'
      + '.timeline-comment{border:1px solid ' + (mode === 'dark' ? '#3d444d' : '#d1d9e0') + ';border-radius:6px;padding:16px;margin:0 0 0}';
  }, theme);
  await s.page.waitForTimeout(150);
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await s.page.screenshot({ path: path.join(SHOTS, 'w-' + name + '-' + theme + '.png') });
}

test('the block follows the description, folded, with GitHub header words', { skip }, async () => {
  const s = await session('light');
  try {
    assert.equal(await state(s), 'shown');
    assert.equal(await hosts(s), 1);
    const follows = await s.page.evaluate(() => document.querySelector('#issue-1234567').nextElementSibling.classList.contains('prr-wt-host'));
    assert.ok(follows, 'it sits right after the description box');
    assert.equal(await outer(s).evaluate((d) => d.open), false);
    assert.equal(await outer(s).locator('summary').first().innerText(), "AI walkthrough\n2 files to read, 2 chapters");
  } finally { await s.ctx.close(); }
});

const REAL = H.fixture('real-conversation.html');

test('the real Conversation page (normal layout, signed in): the block follows the description box and lines up with it', { skip }, async () => {
  const s = await session('light', null, { html: REAL });
  try {
    assert.equal(await state(s), 'shown');
    assert.equal(await hosts(s), 1);
    const got = await s.page.evaluate(() => {
      const host = document.querySelector('.prr-wt-host'), box = document.getElementById('pullrequest-7654321');
      return { after: host.previousElementSibling.id, parent: host.parentElement.id, inLater: document.querySelectorAll('.js-timeline-item .prr-wt-host').length, left: [host.getBoundingClientRect().left, box.getBoundingClientRect().left], width: [host.getBoundingClientRect().width, box.getBoundingClientRect().width], below: host.getBoundingClientRect().top >= box.getBoundingClientRect().bottom };
    });
    assert.deepEqual([got.after, got.parent, got.inLater], ['pullrequest-7654321', 'issue-1234567', 0], 'after the description, and never in a later comment or a review');
    assert.equal(got.left[0], got.left[1], 'GitHub pulls the description 16px left of its column, and the block starts where it does');
    assert.equal(got.width[0], got.width[1]);
    assert.equal(got.below, true);
  } finally { await s.ctx.close(); }
});

test('a review comment is never taken for the description: with the description gone nothing is added', { skip }, async () => {
  const gone = REAL.replace(/<rails-partial class="d-contents__KzrRnz">\s*<div class="TimelineItem TimelineItem--condensed[\s\S]*?<\/rails-partial>/, '');
  assert.ok(!gone.includes('id="pullrequest-') && gone.includes('id="discussion_r55"') && gone.includes('A later comment.'));
  const s = await session('light', null, { html: gone });
  try {
    assert.equal(await state(s), 'no-anchor');
    assert.equal(await hosts(s), 0);
  } finally { await s.ctx.close(); }
});

// The Overview feature preview draws the page another way. This page is written from one look at it, not from a capture.
test('the Overview preview layout: the description is the section named Description, not the review comment before it', { skip }, async () => {
  const preview = '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>preview</title></head><body><main>'
    + '<section aria-labelledby="h-c"><h2 id="h-c" class="sr-only">Review comment</h2><div class="BodyHTMLContainer__a1"><div class="markdown-body"><p>A review comment.</p></div></div></section>'
    + '<section aria-labelledby="h-d" id="desc"><h2 id="h-d" class="sr-only">Description</h2><div class="BodyHTMLContainer__a1"><div class="markdown-body"><p>The description.</p></div></div></section>'
    + '<a href="/acme/widgets/pull/42/commits/' + HEAD + '">last commit</a></main></body></html>';
  const s = await session('light', null, { html: preview });
  try {
    assert.equal(await state(s), 'shown');
    assert.equal(await s.page.evaluate(() => document.querySelector('.prr-wt-host').previousElementSibling.id), 'desc');
  } finally { await s.ctx.close(); }
});

test('open: story, reading order linked to Files changed, chapters per commit', { skip }, async () => {
  const s = await session('light');
  try {
    await outer(s).locator('summary').first().click();
    assert.equal(await outer(s).evaluate((d) => d.open), true);
    assert.match(await s.page.locator(BLOCK + ' .story').innerText(), /^The tab switch event is now counted once per switch\. track sends it\.$/);
    const items = s.page.locator(BLOCK + ' ol > li');
    assert.equal(await items.count(), 3);
    const link = items.nth(0).locator('a');
    assert.equal(await link.getAttribute('href'), '/acme/widgets/pull/42/files#diff-' + sha('src/track.ts'));
    assert.equal(await items.nth(1).locator('a').getAttribute('href'), '/acme/widgets/pull/42/files#diff-' + sha('src/tab.ts'));
    assert.equal(await items.nth(1).locator('.tag').innerText(), 'Skim');
    assert.equal(await items.nth(2).locator('a').count(), 0, 'a step with no file has no link');
    const chapters = s.page.locator(BLOCK + ' ul > li');
    assert.equal(await chapters.count(), 2);
    assert.match(await chapters.nth(0).innerText(), /^ccccccc feat: count tab switches\s+Adds the counter\.\s+2 files$/);
    assert.equal(await s.page.locator(BLOCK + ' .note').count(), 0, 'same commit: no staleness note');
    assert.equal(await s.page.locator(BLOCK + ' details.inner').count(), 0, 'setting off: no second level');
    await shoot(s, 'open', 'light');
    await shoot(s, 'open', 'dark');
  } finally { await s.ctx.close(); }
});

test('open: what users will see, the criteria met, surprises, untested files, what was not checked and findings with no line', { skip }, async () => {
  const more = (fx) => {
    fx.part.changes = [{ what: 'Tab switch count', before: 'Counted on load.', after: 'Counted once per switch.' }];
    fx.part.detailed.criteria = [
      { text: 'Counts a switch', status: 'Met', reason: 'In `track`.', files: ['src/track.ts'] },
      { text: 'Counts once', status: 'Met', reason: '', files: [] },
      { text: 'Has a test', status: 'Met', reason: '', files: [] },
      { text: 'Reports the tab name', status: 'Not found', reason: 'No name is sent.', files: [] }
    ];
    fx.part.surprises = [{ text: 'A retry was added that the ticket does not ask for.', path: 'src/track.ts', line: 40 }];
    fx.part.untested = ['src/tab.ts'];
    fx.part.declined = [{ subject: 'Event names', reason: 'Owned by the analytics team.', category: 'scope' }];
    fx.part.unplaced = [{ id: 'u1', tier: 'question', severity: '', kind: '', ticket_status: '', headline: 'Is the old event still sent?' }];
  };
  const s = await session('light', more);
  try {
    await outer(s).locator('summary').first().click();
    const text = (name) => s.page.locator(BLOCK + ' [data-section="' + name + '"]').innerText();
    const flat = async (name) => (await text(name)).replace(/\s+/g, ' ');
    const titles = await s.page.locator(BLOCK + ' details.w > :not(summary) h4').allInnerTexts();
    const ours = ['What users will see differently', 'Ticket criteria met', 'Surprises', 'Untested', 'Not checked', 'Findings with no line'];
    assert.deepEqual(titles.filter((t) => ours.includes(t)), ours);
    assert.equal(await flat('changes'), 'Tab switch count Before Counted on load. After Counted once per switch.');
    assert.match(await flat('criteria'), /^3 of 4 met /);
    assert.match(await flat('criteria'), /Reports the tab name/);
    assert.doesNotMatch(await flat('criteria'), /Counts once/, 'a criterion that is met is counted, not listed');
    assert.equal(await flat('surprises'), 'A retry was added that the ticket does not ask for. src/track.ts line 40');
    assert.equal(await s.page.locator(BLOCK + ' [data-section="surprises"] a').getAttribute('href'), '/acme/widgets/pull/42/files#diff-' + sha('src/track.ts'));
    assert.equal(await flat('untested'), 'No changed test names this file. src/tab.ts');
    assert.equal(await flat('declined'), 'Event names Owned by the analytics team.');
    assert.equal(await flat('unplaced'), 'Question: Is the old event still sent?');
    await shoot(s, 'sections', 'light');
    await shoot(s, 'sections', 'dark');
  } finally { await s.ctx.close(); }
  const bare = await session('light');
  try {
    await outer(bare).locator('summary').first().click();
    assert.equal(await bare.page.locator(BLOCK + ' [data-section="changes"], ' + BLOCK + ' [data-section="surprises"], ' + BLOCK + ' [data-section="unplaced"]').count(), 0, 'a review that holds none of them gets no empty heading');
  } finally { await bare.ctx.close(); }
});

test('a review for another commit says so', { skip }, async () => {
  const s = await session('light', (fx) => { fx.reviewHead = OTHER; });
  try {
    await outer(s).locator('summary').first().click();
    const note = s.page.locator(BLOCK + ' [role=note]');
    assert.equal(await note.innerText(), 'This walkthrough is for commit ddddddd. The pull request is now at ccccccc.');
    await shoot(s, 'stale', 'light');
  } finally { await s.ctx.close(); }
});

test('review text is drawn as text, never as markup', { skip }, async () => {
  const hostile = '<img src=x onerror="document.title=1"><b>bold</b>';
  const s = await session('light', (fx) => { fx.part.story = hostile; fx.part.reading[0].text = hostile; fx.part.chapters[0].title = hostile; });
  try {
    await outer(s).locator('summary').first().click();
    assert.equal(await s.page.locator(BLOCK + ' img, ' + BLOCK + ' b').count(), 0);
    assert.equal(await s.page.locator(BLOCK + ' .story').innerText(), hostile);
    assert.notEqual(await s.page.title(), '1');
  } finally { await s.ctx.close(); }
});

test('the keyboard opens and closes both levels', { skip }, async () => {
  const s = await session('light', (fx) => { fx.detailed = true; });
  try {
    await s.page.locator(BLOCK + ' summary').first().focus();
    await s.page.keyboard.press('Enter');
    assert.equal(await outer(s).evaluate((d) => d.open), true);
    await s.page.keyboard.press('Tab');
    assert.equal(await s.page.evaluate(() => document.querySelector('.prr-wt-host').shadowRoot.activeElement.tagName), 'A', 'file links come next');
    await s.page.locator(BLOCK + ' details.inner summary').focus();
    await s.page.keyboard.press('Space');
    assert.equal(await inner(s).evaluate((d) => d.open), true);
    await s.page.locator(BLOCK + ' summary').first().focus();
    await s.page.keyboard.press('Space');
    assert.equal(await outer(s).evaluate((d) => d.open), false);
  } finally { await s.ctx.close(); }
});

test('it is added once, survives redraws and comes back after a page swap', { skip }, async () => {
  const s = await session('light');
  try {
    await outer(s).locator('summary').first().click();
    for (let i = 0; i < 3; i++) await s.page.evaluate(() => document.dispatchEvent(new Event('turbo:load')));
    await s.page.waitForTimeout(500);
    assert.equal(await hosts(s), 1);
    assert.equal(await outer(s).evaluate((d) => d.open), true, 'a redraw keeps the fold as it was');
    await s.page.evaluate(() => { document.querySelector('.prr-wt-host').remove(); document.dispatchEvent(new Event('turbo:load')); });
    await s.page.waitForFunction(() => document.querySelectorAll('.prr-wt-host').length === 1, null, { timeout: 5000 });
    assert.equal(await state(s), 'shown');
    const loads = await s.worker.evaluate(() => self.__calls.filter((c) => c.op === 'get_part').length);
    assert.equal(loads, 1, 'the review is read once inside the keep time');
  } finally { await s.ctx.close(); }
});

test('with no review, no description box or another page, nothing is added', { skip }, async () => {
  const none = await session('light', (fx) => { fx.none = true; });
  try {
    assert.equal(await state(none), 'no-review');
    assert.equal(await hosts(none), 0);
  } finally { await none.ctx.close(); }
  const bare = await session('light', null, { html: '<!doctype html><html><body><div class="x">no discussion</div></body></html>' });
  try {
    assert.equal(await state(bare), 'no-anchor');
    assert.equal(await hosts(bare), 0);
  } finally { await bare.ctx.close(); }
  const files = await session('light', null, { url: URL + '/files' });
  try {
    assert.equal(await state(files), 'idle');
    assert.equal(await hosts(files), 0);
  } finally { await files.ctx.close(); }
  const empty = await session('light', (fx) => { fx.part = { story: '', reading: [], chapters: [], detailed: null, head_sha: HEAD }; });
  try {
    assert.equal(await state(empty), 'empty');
    assert.equal(await hosts(empty), 0);
  } finally { await empty.ctx.close(); }
});

// Every other test here loads a copy with open shadow roots, to read them. This one loads the extension as it ships.
test('as shipped, the block\'s shadow root is closed: a script of the page cannot read the walkthrough', { skip }, async () => {
  const s = await session('light', null, { asShipped: true });
  try {
    assert.equal(await state(s), 'shown');
    const seen = await s.page.evaluate(() => {
      const host = document.querySelector('.prr-wt-host');
      return { root: host.shadowRoot, text: host.textContent, kids: host.children.length, drawn: host.getBoundingClientRect().height > 20 };
    });
    assert.deepEqual(seen, { root: null, text: '', kids: 0, drawn: true });
  } finally { await s.ctx.close(); }
});
