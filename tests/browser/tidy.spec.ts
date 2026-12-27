// GitHub's Copilot controls are hidden and its codespace button moves into Review tools, each until switched off in Preferences.
// The Copilot markup here is made up: no saved page holds those controls. The codespace link is from classic-files-header.html.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const H = require('./harness.ts');

const URL_FILES = 'https://github.com/acme/parcels/pull/128/files';
const HIDDEN = ['nav-link', 'ask', 'attach', 'partial', 'menu', 'request', 'words'];
const KEPT = ['prose', 'code', 'user', 'mine', 'plain'];
const PAGE = '<!doctype html><title>t</title><header><a id="nav-link" href="/copilot">Chat</a></header>'
  + '<button id="ask" aria-label="Ask Copilot about this diff">A</button><button id="attach" aria-label="Attach to Copilot Chat">+</button>'
  + '<react-partial id="partial" partial-name="copilot-code-chat" style="display:block">chat</react-partial>'
  + '<ul role="menu"><li id="menu" role="menuitem" aria-label="Explain with Copilot">Explain</li></ul>'
  + '<button id="request" data-testid="copilot-review-button">Request</button><ul id="late" role="menu"></ul>'
  + '<div class="markdown-body"><p id="prose">Ask Copilot</p><a id="user" href="/copilot-fan">copilot-fan</a></div>'
  + '<table><tr><td class="blob-code"><button id="code">Ask Copilot</button></td></tr></table>'
  + '<div class="comment-body"><a id="mine" href="/copilot">Copilot</a></div><a id="plain" href="/apps/copilot-pull-request-reviewer">Copilot</a>';

const shown = (page: import('playwright').Page, ids: string[]) => page.evaluate((list: string[]) => list.filter((id) => document.getElementById(id)!.getClientRects().length), ids);
async function prefer(ctx: import('playwright').BrowserContext, settings: object) {
  const worker = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker');
  await worker.evaluate((held: object) => chrome.storage.local.set({ 'prr.settings': held }), settings);
}

test('Copilot controls are hidden, late menus too, and what people wrote is left alone', { skip: H.skip }, async () => {
  const ctx = await H.launch();
  try {
    const page = await H.open(ctx, URL_FILES, PAGE);
    await page.evaluate(() => { document.getElementById('late')!.innerHTML = '<li id="words"><button type="button">Ask Copilot</button></li>'; });
    await page.waitForFunction(() => !document.getElementById('words')!.getClientRects().length);
    assert.deepEqual(await shown(page, HIDDEN), []);
    assert.deepEqual(await shown(page, KEPT), KEPT);
    await prefer(ctx, { hide_copilot: false });
    await page.waitForFunction(() => document.documentElement.hasAttribute('data-prr-show-copilot'));
    assert.deepEqual(await shown(page, HIDDEN), HIDDEN);
    assert.equal(await page.locator('[data-prr-copilot]').count(), 0);
  } finally { await ctx.close(); }
});

const ROWS = '<!doctype html><title>t</title>'
  + '<ul role="menu"><li id="sub" role="menuitem">' + '<svg class="octicon octicon-copilot"></svg> More</li></ul>'
  + '<button id="explain">Explain error</button><button id="about">Ask about this diff</button><button id="about2">Ask Copilot about this diff</button>'
  + '<div id="copilot-code-review-limits-banner">limit</div>'
  + '<ul><li id="commit"><a aria-label="Fix Copilot crash">Fix Copilot crash</a> <button id="branch" aria-label="Switch to copilot-tools branch">b</button></li>'
  + '<li id="row"><button id="inrow">Ask Copilot</button> a.ts</li></ul>'
  + '<a id="file" aria-label="Open file with Copilot helpers.ts">file</a><button id="title" aria-label="Add docs to Copilot setup">t</button>'
  + '<ul role="menu"><li id="named" role="menuitem" aria-label="Go to commit: fix Copilot crash">c</li></ul>'
  + '<div class="commit-desc"><button id="desc">Ask Copilot</button></div><h1 class="markdown-title"><a id="heading" href="/copilot">Copilot</a></h1>';

test('labels holding commit titles or file names stay, and the newer Copilot controls go', { skip: H.skip }, async () => {
  const ctx = await H.launch();
  try {
    const page = await H.open(ctx, URL_FILES, ROWS);
    await page.locator('#inrow').waitFor({ state: 'hidden' });
    assert.deepEqual(await shown(page, ['sub', 'explain', 'about', 'about2', 'copilot-code-review-limits-banner', 'inrow']), []);
    const kept = ['commit', 'branch', 'row', 'file', 'title', 'named', 'desc', 'heading'];
    assert.deepEqual(await shown(page, kept), kept);
  } finally { await ctx.close(); }
});

// the shape of the Files changed toolbar button: icon only, named by the tooltip beside it
const ICON = '<svg class="octicon octicon-copilot" width="16" height="16"></svg>';
const TOOLBAR = '<!doctype html><title>t</title><div id="bar" style="display:flex;gap:8px"><button id="comments">c</button>'
  + '<div id="wrap"><button id="panel" type="button" data-component="IconButton" aria-labelledby="_r_1_">' + ICON + '</button>'
  + '<span id="_r_1_" class="prc-TooltipV2-Tooltip-tLeuB" role="tooltip">Open Copilot panel</span></div>'
  + '<button id="side">s</button></div>'
  + '<button id="bare">' + ICON + '</button><button id="tipped" aria-labelledby="_r_2_">x</button><button id="classic">y</button><tool-tip for="classic">Ask Copilot</tool-tip>'
  + '<a id="author" href="/apps/copilot-pull-request-reviewer">' + ICON + '</a><button id="other" aria-labelledby="_r_3_">z</button><span id="_r_3_" role="tooltip">Open side panel</span>';

test('the Copilot icon button named by its tooltip goes with its wrapper, leaving no gap', { skip: H.skip }, async () => {
  const ctx = await H.launch();
  try {
    const page = await H.open(ctx, URL_FILES, TOOLBAR);
    await page.locator('#panel').waitFor({ state: 'hidden' });
    // its tooltip arrives after the button
    await page.evaluate(() => document.body.insertAdjacentHTML('beforeend', '<span id="_r_2_" role="tooltip">Open Copilot chat</span>'));
    await page.locator('#tipped').waitFor({ state: 'hidden' });
    assert.deepEqual(await shown(page, ['wrap', 'panel', '_r_1_', 'bare', 'classic']), []);
    assert.deepEqual(await shown(page, ['comments', 'side', 'author', 'other']), ['comments', 'side', 'author', 'other']);
    const gap = await page.evaluate(() => document.getElementById('side')!.getBoundingClientRect().left - document.getElementById('comments')!.getBoundingClientRect().right);
    assert.equal(gap, 8);
  } finally { await ctx.close(); }
});

test('Review in codespace moves into Review tools, and comes back when switched off', { skip: H.skip }, async () => {
  const ctx = await H.launch();
  try {
    const page = await H.open(ctx, URL_FILES, H.fixture('classic-files-header.html'));
    const theirs = page.locator('a[aria-label="Review this pull request in a codespace"]');
    await page.evaluate(() => document.querySelector('a[aria-label*="codespace"]')!.addEventListener('click', (e) => { e.preventDefault(); document.body.dataset.opened = 'yes'; }));
    await theirs.waitFor({ state: 'hidden' });
    await page.locator('.js-reviews-container:has(> a[aria-label*="codespace"])').waitFor({ state: 'hidden' });
    await page.getByRole('button', { name: 'Review tools' }).click();
    await page.getByRole('menuitem', { name: /Review in codespace/ }).click();
    assert.equal(await page.evaluate(() => document.body.dataset.opened), 'yes');
    await prefer(ctx, { codespace_menu: false });
    await theirs.waitFor({ state: 'visible' });
  } finally { await ctx.close(); }
});
