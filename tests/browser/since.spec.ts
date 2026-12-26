// Since your last look: the See what changed link on the Claude row
// Run against a stand-in helper. PRR_PLAYWRIGHT and PRR_CHROME choose the packages, PRR_SHOTS a folder for screenshots.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const S = require('./v3-support.ts');

const { skip } = S;
const H = require('./harness.ts');

const listing = (sha: any) => H.fixture('classic-conversation.html').replace('<div class="js-discussion">', '<div class="js-discussion"><code><a href="/acme/widgets/pull/42/commits/' + sha + '">Add a total</a></code>');

test('the Claude row offers See what changed when there are new commits, linking to the commits since the review', { skip }, async () => {
  const s = await S.session('light', (fx: any) => { fx.reviewHead = S.OLD_HEAD; }, { html: listing(S.OLD_HEAD) });
  try {
    await s.github.waitForFunction(() => (document.querySelector('[data-prr-row="claude"]') as HTMLElement)?.dataset.prrState === 'new-commits', null, { timeout: 10000 });
    const links = s.github.locator('[data-prr-row="claude"] a.prr-rr-link');
    assert.equal(await links.first().innerText(), 'See what changed');
    assert.equal(await links.first().getAttribute('href'), '/acme/widgets/pull/42/files/' + S.OLD_HEAD + '..HEAD');
  } finally { await s.ctx.close(); }
});

test('after a force push the reviewed commit is not listed, so there is no See what changed link', { skip }, async () => {
  const s = await S.session('light', (fx: any) => { fx.reviewHead = S.OLD_HEAD; });
  try {
    await s.github.waitForFunction(() => (document.querySelector('[data-prr-row="claude"]') as HTMLElement)?.dataset.prrState === 'new-commits', null, { timeout: 10000 });
    assert.equal(await s.github.getByRole('link', { name: 'See what changed' }).count(), 0);
  } finally { await s.ctx.close(); }
});
