// Copy page diagnostics against saved pages served as github.com: the report, what it leaves out, and the side panel's footer button
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const H = require('./harness');

const REACT = 'https://github.com/acme/widgets/pull/42/changes';
const CONVERSATION = 'https://github.com/acme/widgets/pull/42';
const CHECKS = 'https://github.com/acme/widgets/pull/42/checks';
const CLASSIC_FILES = 'https://github.com/vitejs/vite/pull/18185/files';
const SECRETS = ['SECRET-BODY-TEXT', 'SECRET-DESC-TEXT', 'SECRET-CHECK-TEXT', 'secretperson', 'Alice Secretname', 'src/secret', 'secretName', '1234567890', 'c79198bbb83c2cda'];
const skip = H.skip;

async function report(ctx) {
  const got = await H.diagnose(ctx);
  assert.ok(got.reply, 'a tab answered');
  assert.equal(got.reply.ok, true, JSON.stringify(got.reply));
  return { text: got.reply.text, data: JSON.parse(got.reply.text), tab: got.tab };
}

test('the new React page: every captured selector is found, and nothing private is printed', { skip }, async () => {
  const ctx = await H.launch();
  try {
    const page = await H.open(ctx, REACT, H.fixture('react-changes.html'));
    const before = await page.evaluate(() => document.body.innerHTML);
    const { text, data } = await report(ctx);
    assert.equal(data.page.flavour, 'react');
    assert.equal(data.page.urlKind, 'pull-changes');
    assert.equal(data.page.signedIn, true);
    const c = data.comments.newPage;
    for (const key of ['containerById', 'markerNavigation', 'reviewThread', 'containerClass', 'header', 'bodyContainer', 'reactionsToolbar', 'diffCell']) {
      assert.equal(c[key].count, 1, key + ' ' + c[key].selector);
    }
    assert.equal(c.containerById.first.sig, 'div#r<n10>.ReviewThreadContainer__');
    assert.equal(data.comments.pendingLabel.count, 1);
    assert.equal(data.comments.classic.discussionId.count, 0);
    assert.equal(data.header.viewed.found, true);
    assert.equal(data.surfaces.submit.found, true);
    assert.equal(data.surfaces.submit.counter.found, true);
    assert.equal(data.surfaces.tabs.by, 'nav[aria-label="Pull request navigation"]');
    assert.deepEqual(data.surfaces.tabs.links.map((l) => l.label), ['Conversation', 'Commits', 'Checks', 'Files changed']);
    assert.deepEqual(data.surfaces.tabs.links.map((l) => l.current), ['false', '', '', 'page']);
    assert.equal(data.surfaces.files.found, true);
    assert.equal(data.surfaces.files.headersWithAPath, 1);
    assert.equal(data.surfaces.hunks.found, true);
    assert.equal(data.surfaces.reviewers.found, false);
    assert.deepEqual(data.surfaces.reviewers.fallback, []);
    assert.ok(data.surfaces.reviewers.tried.length >= 3, 'the tried selectors are listed');
    assert.equal(data.extension.anchorModules.tabs, '1');
    for (const secret of SECRETS) assert.ok(!text.includes(secret), 'the report must not hold ' + secret);
    assert.ok(!/\bacme\b|\bwidgets\b/.test(text), 'no owner or repository name');
    // the throwaway elements are gone and the page is as it was
    assert.equal(await page.locator('[data-prr-probe]').count(), 0);
    assert.equal(await page.evaluate(() => document.body.innerHTML), before);
    assert.ok(data.probes.length >= 3 && data.probes.every((p) => p.tried), JSON.stringify(data.probes));
  } finally { await ctx.close(); }
});

test('the classic Conversation page: sidebar, description, tab strip, Submit review', { skip }, async () => {
  const ctx = await H.launch('dark');
  try {
    await H.open(ctx, CONVERSATION, H.fixture('classic-conversation.html'));
    const { text, data } = await report(ctx);
    assert.equal(data.page.flavour, 'classic');
    assert.equal(data.page.urlKind, 'pull-conversation');
    assert.equal(data.page.colorMode, 'dark');
    assert.equal(data.surfaces.reviewers.found, true);
    assert.equal(data.surfaces.reviewers.by, '#partial-discussion-sidebar .discussion-sidebar-item:has(heading=Reviewers)');
    assert.equal(data.surfaces.description.found, true);
    assert.equal(data.surfaces.tabs.by, 'nav.tabnav-tabs');
    assert.equal(data.surfaces.submit.found, true);
    assert.equal(data.surfaces.submit.counter.found, true);
    assert.equal(data.surfaces.files.found, false);
    assert.equal(data.surfaces.checks.found, false);
    for (const secret of SECRETS) assert.ok(!text.includes(secret), 'the report must not hold ' + secret);
    assert.ok(!text.includes('[aria=secretperson]'));
  } finally { await ctx.close(); }
});

test('the real Conversation page (normal layout, signed in): the description and the Reviewers block', { skip }, async () => {
  const ctx = await H.launch('dark');
  try {
    await H.open(ctx, CONVERSATION, H.fixture('real-conversation.html'));
    const { text, data } = await report(ctx);
    assert.equal(data.page.urlKind, 'pull-conversation');
    assert.equal(data.surfaces.reviewers.by, '#partial-discussion-sidebar .discussion-sidebar-item:has(heading=Reviewers)');
    assert.equal(data.surfaces.description.by, '.js-discussion [id^=pullrequest-].timeline-comment');
    assert.equal(data.surfaces.description.count, 1, 'the description only, not the later comment or the review comment');
    for (const secret of SECRETS.concat('SECRET-REVIEW-TEXT')) assert.ok(!text.includes(secret), 'the report must not hold ' + secret);
  } finally { await ctx.close(); }
});

test('the real React Files changed page (normal layout, signed in): file headers, hunk headers, the Submit review button and its count', { skip }, async () => {
  const ctx = await H.launch();
  try {
    await H.open(ctx, REACT, H.fixture('react-files.html'));
    const { text, data } = await report(ctx);
    assert.equal(data.page.urlKind, 'pull-changes');
    assert.equal(data.surfaces.files.by, 'div[class*="diffHeaderWrapper"]');
    assert.deepEqual([data.surfaces.files.count, data.surfaces.files.headersWithAPath, data.surfaces.files.diffContainers, data.surfaces.files.diffContainersWithoutHeader], [3, 3, 3, 0]);
    assert.equal(data.surfaces.hunks.by, 'td[data-diff-cell="hunk"]');
    assert.equal(data.surfaces.hunks.count, 3);
    assert.equal(data.surfaces.submit.by, 'button[class*="ReviewMenuButton"]');
    assert.equal(data.surfaces.submit.count, 1);
    assert.equal(data.surfaces.submit.counter.found, true);
    assert.ok(data.surfaces.submit.fallback.includes('button:text(Submit review)'), 'the button\'s text, "Submit reviewReview2 ( 2 )", is matched too');
    // GitHub labels the diff table "Diff for: <path>" and a header button "Expand all lines: <path>": neither label is printed
    for (const secret of ['src/app.ts', 'yarn.lock', 'schema.ts', 'secretperson']) assert.ok(!text.includes(secret), 'the report must not hold ' + secret);
    assert.ok(text.includes('table[role=grid][aria=<withheld>]'), 'the table is still named, without its label');
  } finally { await ctx.close(); }
});

test('the Checks tab: the left list, its rows and the right pane', { skip }, async () => {
  const ctx = await H.launch();
  try {
    await H.open(ctx, CHECKS, H.fixture('classic-checks.html'));
    const { text, data } = await report(ctx);
    assert.equal(data.page.urlKind, 'pull-checks');
    assert.equal(data.surfaces.checks.by, 'aside[aria-label="Check suites"]');
    assert.equal(data.surfaces.checks.rows, 2, 'one row per check run');
    assert.equal(data.surfaces.checks.pane.found, true);
    assert.ok(data.surfaces.checks.fallback.includes('[aria-label="Check suites"]'), 'the wider selector is listed as a fallback');
    assert.ok(!text.includes('SECRET-CHECK-TEXT'));
  } finally { await ctx.close(); }
});

test('the saved classic Files changed page: file headers, hunk headers, no comments', { skip }, async () => {
  const ctx = await H.launch();
  try {
    await H.open(ctx, CLASSIC_FILES, H.pluginFixture('files-changed-vite-18185.html'));
    const { text, data } = await report(ctx);
    assert.equal(data.page.flavour, 'classic');
    assert.equal(data.surfaces.files.found, true);
    assert.ok(data.surfaces.files.count >= 3, 'a header for each file: ' + data.surfaces.files.count);
    assert.equal(data.surfaces.files.headersWithAPath, data.surfaces.files.count);
    assert.equal(data.surfaces.hunks.by, 'td.blob-code-hunk');
    assert.equal(data.comments.newPage.reviewThread.count, 0);
    assert.ok(!text.includes('packages/vite'), 'no file path');
    assert.equal(await ctx.pages().at(-1).locator('[data-prr-probe]').count(), 0);
  } finally { await ctx.close(); }
});

test('the panel footer copies the report, or shows it to select when the page blocks copying', { skip }, async () => {
  const ctx = await H.launch();
  try {
    await H.open(ctx, REACT, H.fixture('react-changes.html'));
    const { tab } = await report(ctx);
    const panel = await ctx.newPage();
    await panel.goto('chrome-extension://' + H.extensionId() + '/panel/panel.html?tab=' + tab);
    assert.equal(await panel.locator('button#diag').textContent(), 'Copy page diagnostics');
    await panel.click('button#diag');
    await panel.waitForFunction(() => /^(Copied|Copying was blocked)/.test(document.querySelector('#diag-status').textContent), null, { timeout: 10000 });
    const status = await panel.evaluate(() => ({ text: document.querySelector('#diag-status').textContent, hidden: document.querySelector('#diag-text').hidden, value: document.querySelector('#diag-text').value }));
    if (/^Copied/.test(status.text)) assert.ok(status.hidden);
    else assert.equal(status.hidden, false, status.text);
    if (!status.hidden) assert.equal(JSON.parse(status.value).page.flavour, 'react');
    // a tab that is not a GitHub page says what to do
    const none = await ctx.newPage();
    await none.goto('chrome-extension://' + H.extensionId() + '/panel/panel.html?tab=99999');
    await none.click('button#diag');
    await none.waitForFunction(() => document.querySelector('#diag-status').dataset.tone === 'danger', null, { timeout: 10000 });
    assert.match(await none.textContent('#diag-status'), /Open a GitHub pull request page/);
  } finally { await ctx.close(); }
});
