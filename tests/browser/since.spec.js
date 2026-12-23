// Since your last look: the See what changed link on the Claude row
// Run against a stand-in helper. PRR_PLAYWRIGHT and PRR_CHROME choose the packages, PRR_SHOTS a folder for screenshots.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const S = require('./v3-support');

const { skip } = S;

test('the Claude row offers See what changed when there are new commits, linking to GitHub\'s own comparison', { skip }, async () => {
  const s = await S.session('light', (fx) => { fx.reviewHead = S.OLD_HEAD; });
  try {
    await s.github.waitForFunction(() => document.querySelector('[data-prr-row="claude"]')?.dataset.prrState === 'new-commits', null, { timeout: 10000 });
    const links = s.github.locator('[data-prr-row="claude"] a.prr-rr-link');
    assert.equal(await links.first().innerText(), 'See what changed');
    assert.equal(await links.first().getAttribute('href'), '/acme/widgets/compare/' + S.OLD_HEAD + '...' + S.HEAD);
  } finally { await s.ctx.close(); }
});
