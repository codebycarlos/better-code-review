// What the anchors find on saved pages served as github.com: which selector wins, and how many elements
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const H = require('./harness.ts');

const REACT = 'https://github.com/acme/widgets/pull/42/changes';
const CONVERSATION = 'https://github.com/acme/widgets/pull/42';
const CHECKS = 'https://github.com/acme/widgets/pull/42/checks';
const CLASSIC_FILES = 'https://github.com/acme/parcels/pull/128/files';
const SIDEBAR = '#partial-discussion-sidebar .discussion-sidebar-item:has(heading=Reviewers)';
const skip = H.skip;

function anchorSource() {
  const manifest = JSON.parse(fs.readFileSync(path.join(H.EXT, 'manifest.json'), 'utf8'));
  const files = manifest.content_scripts.flatMap((entry: any) => entry.js).filter((file: any) => file.startsWith('content/anchors/'));
  return 'self.PRR = { config: { graceMs: 0 } };\n' + files.map((file: any) => fs.readFileSync(path.join(H.EXT, file), 'utf8')).join('\n;\n');
}

function read() {
  const A = self.PRR.anchors;
  const found = (scan: any) => ({ by: scan.by, count: scan.elements.length, tried: scan.tried.length });
  const out = {};
  ['submit', 'reviewers', 'checks', 'files', 'hunks', 'description', 'tabs'].forEach((name) => { (out as any)[name] = found((A as any)[name].find()); });
  const strip = A.tabs.find().elements[0];
  (out as any).tabLinks = A.tabs.links(strip).map((a) => [a.textContent.replace(/\d+/g, '').replace(/\s+/g, ' ').trim(), a.getAttribute('aria-current') || '']);
  (out as any).counter = Boolean(A.submit.counter(A.submit.find().elements[0]));
  const headers = A.files.find().elements;
  const boxes = Array.from(document.querySelectorAll('div[id^="diff-"]')).filter((n) => /^diff-[0-9a-f]{64}$/.test(n.id));
  (out as any).headersWithAPath = headers.filter((h) => A.files.pathOf(h)).length;
  (out as any).diffBoxes = [boxes.length, boxes.filter((n) => !headers.some((h) => n.contains(h))).length];
  const list = A.checks.find().elements[0];
  (out as any).rows = list ? A.checks.rows(list).length : 0;
  (out as any).pane = A.checks.pane().elements.length;
  (out as any).pending = A.comments.pendingLabels().length;
  return out;
}

async function onPage(url: string, html: any, run: any) {
  const ctx = await H.launch();
  try {
    const page = await H.open(ctx, url, html);
    await page.evaluate(anchorSource());
    await run(await page.evaluate(read), page);
  } finally { await ctx.close(); }
}

test('the new React page: the comment, tab strip, file header, hunk and Submit review anchors', { skip }, async () => {
  await onPage(REACT, H.fixture('react-changes.html'), async (got: any, page: import('playwright').Page) => {
    for (const selector of ['[data-marker-navigation-comment-id]', 'div[data-testid="review-thread"]', '[class*="ReviewThreadContainer"]',
      'div[data-testid="comment-header"]', 'div[class*="BodyHTMLContainer"] > div.markdown-body', 'div[role="toolbar"][aria-label="Reactions"]',
      'td[data-diff-cell="text"][data-line-anchor]']) assert.equal(await page.locator(selector).count(), 1, selector);
    assert.equal(await page.evaluate(() => Array.from(document.querySelectorAll('div[id^="r"]')).filter((n) => /^r\d+$/.test(n.id)).length), 1);
    assert.equal(await page.locator('[id^="discussion_r"]').count(), 0);
    assert.equal(got.pending, 1);
    assert.equal(await page.getByText(/^\d+ ?\/ ?\d+ viewed$/).count() > 0, true);
    assert.ok(got.submit.count > 0);
    assert.equal(got.counter, true);
    assert.equal(got.tabs.by, 'nav[aria-label="Pull request navigation"]');
    assert.deepEqual(got.tabLinks, [['Conversation', 'false'], ['Commits', ''], ['Checks', ''], ['Files changed', 'page']]);
    assert.ok(got.files.count > 0);
    assert.equal(got.headersWithAPath, 1);
    assert.ok(got.hunks.count > 0);
    assert.equal(got.reviewers.count, 0);
    assert.ok(got.reviewers.tried >= 3);
  });
});

test('the classic Conversation page: sidebar, description, tab strip, Submit review', { skip }, async () => {
  await onPage(CONVERSATION, H.fixture('classic-conversation.html'), async (got: any) => {
    assert.equal(got.reviewers.by, SIDEBAR);
    assert.ok(got.description.count > 0);
    assert.equal(got.tabs.by, 'nav.tabnav-tabs');
    assert.ok(got.submit.count > 0);
    assert.equal(got.counter, true);
    assert.equal(got.files.count, 0);
    assert.equal(got.checks.count, 0);
  });
});

test('the real Conversation page (normal layout, signed in): the description and the Reviewers block', { skip }, async () => {
  await onPage(CONVERSATION, H.fixture('real-conversation.html'), async (got: any) => {
    assert.equal(got.reviewers.by, SIDEBAR);
    assert.equal(got.description.by, '.js-discussion [id^=pullrequest-].timeline-comment');
    assert.equal(got.description.count, 1, 'the description only, not the later comment or the review comment');
  });
});

test('the real React Files changed page (normal layout, signed in): file headers, hunk headers, the Submit review button and its count', { skip }, async () => {
  await onPage(REACT, H.fixture('react-files.html'), async (got: any) => {
    assert.equal(got.files.by, 'div[class*="diffHeaderWrapper"]');
    assert.deepEqual([got.files.count, got.headersWithAPath, ...got.diffBoxes], [3, 3, 3, 0]);
    assert.deepEqual([got.hunks.by, got.hunks.count], ['td[data-diff-cell="hunk"]', 3]);
    assert.deepEqual([got.submit.by, got.submit.count], ['button[class*="ReviewMenuButton"]', 1]);
    assert.equal(got.counter, true);
  });
});

test('the Checks tab: the left list, its rows and the right pane', { skip }, async () => {
  await onPage(CHECKS, H.fixture('classic-checks.html'), async (got: any) => {
    assert.equal(got.checks.by, 'aside[aria-label="Check suites"]');
    assert.equal(got.rows, 2, 'one row per check run');
    assert.ok(got.pane > 0);
  });
});

test('the saved classic Files changed page: file headers, hunk headers, no comments', { skip }, async () => {
  await onPage(CLASSIC_FILES, H.pluginFixture('files-changed-classic.html'), async (got: any, page: import('playwright').Page) => {
    assert.ok(got.files.count >= 3, 'a header for each file: ' + got.files.count);
    assert.equal(got.headersWithAPath, got.files.count);
    assert.equal(got.hunks.by, 'td.blob-code-hunk');
    assert.equal(await page.locator('div[data-testid="review-thread"]').count(), 0);
  });
});
