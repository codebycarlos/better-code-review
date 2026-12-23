// Were my comments addressed: the chip on each of your own submitted comments
// Run against a stand-in helper. PRR_PLAYWRIGHT and PRR_CHROME choose the packages, PRR_SHOTS a folder for screenshots.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const S = require('./v3-support');

const { skip } = S;
const CHIP = '[data-prr-chip="addressed"]';
const HOSTILE = '<img src=x onerror="window.__pwned=1"> nit';
const COMPARE = 'https://github.com/acme/widgets/compare/' + 'c'.repeat(40) + '...' + S.HEAD;

const row = (id, state, more) => Object.assign({
  id, path: 'src/cache.ts', line: 10 + id, pending: false, state, resolved: state === 'Resolved', outdated: state === 'Outdated', changed: state === 'Code changed nearby' ? true : null,
  replies: state === 'Replied' ? 1 : 0, url: 'https://github.com/acme/widgets/pull/42#discussion_r' + id, excerpt: 'Please rename ' + id, hunk: [], compare_url: COMPARE
}, more);

function shape(fx) {
  const comments = [
    row(101, 'Code changed nearby', { hunk: ['@@ -8,3 +8,3 @@', ' keep', '-old', '+new'] }),
    row(102, 'Resolved'),
    row(103, 'No change', { pending: true }),
    row(105, 'Replied', { excerpt: HOSTILE })
  ];
  fx.addressed = { login: 'reviewer', head: S.HEAD, comments, total: 4, counts: { Resolved: 1, Outdated: 0, 'Code changed nearby': 1, Replied: 1, 'No change': 1, 'Not known': 0 }, threads_known: true, unavailable: '' };
}

const PAGE = () => S.conversationWith([
  { dom: 'r101', text: 'Please rename 101' },
  { dom: 'discussion_r102', text: 'Please rename 102' },
  { dom: 'r103', text: 'Please rename 103', pending: true },
  { dom: 'r104', text: 'Someone else wrote this one' }
]);

async function onPage(scheme, change) {
  const s = await S.session(scheme, (fx) => { shape(fx); if (change) change(fx); }, { html: PAGE() });
  await s.github.waitForFunction(() => document.documentElement.dataset.prrAddressedState && document.documentElement.dataset.prrAddressedState !== 'idle', null, { timeout: 10000 });
  await s.github.waitForTimeout(300);
  return s;
}

test('your submitted comments get a chip with their state; a pending one and another person\'s get none', { skip }, async () => {
  const s = await onPage('light');
  try {
    const chips = await s.github.locator(CHIP).allInnerTexts();
    assert.deepEqual(chips, ['Code changed nearby', 'Resolved']);
    assert.equal(await s.github.locator('#r101').getAttribute('data-prr-addressed'), 'Code changed nearby');
    assert.equal(await s.github.locator('#discussion_r102').getAttribute('data-prr-addressed'), 'Resolved');
    assert.equal(await s.github.locator('#r103').getAttribute('data-prr-addressed'), null);
    assert.equal(await s.github.locator('#r104').getAttribute('data-prr-addressed'), null);
    assert.equal(await s.github.evaluate(() => document.documentElement.dataset.prrAddressedState), 'shown');
    const asked = (await s.calls('addressed')).filter((c) => c.caller === 'github');
    assert.equal(asked.length, 1, 'one request serves every comment');
    assert.deepEqual([asked[0].fields.owner, asked[0].fields.repo, asked[0].fields.pr], ['acme', 'widgets', '42']);
    await S.shoot(s.github, 'v3-chip-light', '#r101');
  } finally { await s.ctx.close(); }
});

test('the chip sits under the comment text, is added once however often the page redraws, and follows a new state', { skip }, async () => {
  const s = await onPage('light');
  try {
    assert.equal(await s.github.locator('#r101 .js-comment-body + .prr-addr-row ' + CHIP).count(), 1, 'right after the text');
    await s.github.evaluate(() => { for (let i = 0; i < 3; i++) document.body.appendChild(document.createElement('div')); });
    await s.github.waitForTimeout(600);
    assert.equal(await s.github.locator(CHIP).count(), 2);
    await s.github.evaluate(() => { document.querySelector('#r101').dataset.prrAddressed = 'stale'; document.body.appendChild(document.createElement('p')); });
    await s.github.waitForTimeout(600);
    assert.equal(await s.github.locator(CHIP).count(), 2, 'a changed state replaces the chip instead of adding one');
    assert.equal(await s.github.locator('#r101').getAttribute('data-prr-addressed'), 'Code changed nearby');
  } finally { await s.ctx.close(); }
});

test('only Code changed nearby is a link, and it opens GitHub\'s comparison in a new tab', { skip }, async () => {
  const s = await onPage('light');
  try {
    const changed = s.github.locator('#r101 ' + CHIP);
    assert.equal(await changed.evaluate((n) => n.tagName), 'BUTTON');
    assert.match(await changed.getAttribute('title'), /does not say the comment was fixed/);
    assert.equal(await s.github.locator('#discussion_r102 ' + CHIP).evaluate((n) => n.tagName), 'SPAN');
    await s.ctx.route('https://github.com/acme/widgets/compare/**', (route) => route.abort());
    const asked = s.ctx.waitForEvent('request', { predicate: (r) => r.url() === COMPARE, timeout: 5000 });
    await changed.click();
    assert.equal((await asked).url(), COMPARE);
  } finally { await s.ctx.close(); }
});

test('a state the helper invents is drawn as text with the neutral tone', { skip }, async () => {
  const s = await onPage('light', (fx) => { fx.addressed.comments[1].state = HOSTILE; });
  try {
    const chip = s.github.locator('#discussion_r102 ' + CHIP);
    assert.equal(await chip.innerText(), HOSTILE);
    assert.equal(await chip.getAttribute('data-tone'), 'secondary');
    assert.equal(await s.github.locator('#discussion_r102 img').count(), 0);
    assert.equal(await s.github.evaluate(() => window.__pwned), undefined);
  } finally { await s.ctx.close(); }
});

test('a helper that cannot read GitHub, or is not there, leaves the page alone', { skip }, async () => {
  const none = await onPage('light', (fx) => { fx.addressed.unavailable = 'gh: not logged in'; });
  try {
    assert.equal(await none.github.locator(CHIP).count(), 0);
    assert.equal(await none.github.evaluate(() => document.documentElement.dataset.prrAddressedState), 'message');
  } finally { await none.ctx.close(); }
  const down = await onPage('light', (fx) => { fx.addressedDown = 'host-error'; });
  try {
    assert.equal(await down.github.locator(CHIP).count(), 0);
    assert.equal(await down.github.locator('#r101').getAttribute('data-prr-addressed'), null);
  } finally { await down.ctx.close(); }
});

test('a page with no review comments asks nothing', { skip }, async () => {
  const s = await S.session('light', shape);
  try {
    await s.github.waitForFunction(() => document.documentElement.dataset.prrAddressedState === 'no-comments', null, { timeout: 10000 });
    assert.deepEqual(await s.calls('addressed').then((c) => c.filter((x) => x.caller === 'github')), []);
  } finally { await s.ctx.close(); }
});

test('the chip matches the dark theme', { skip }, async () => {
  const s = await onPage('dark');
  try {
    await s.github.evaluate(() => { document.documentElement.setAttribute('data-color-mode', 'dark'); document.body.style.background = '#0d1117'; document.body.style.color = '#f0f6fc'; });
    const color = await s.github.locator('#r101 ' + CHIP).evaluate((n) => getComputedStyle(n).color);
    assert.notEqual(color, 'rgb(89, 99, 110)');
    await S.shoot(s.github, 'v3-chip-dark', '#r101');
  } finally { await s.ctx.close(); }
});
