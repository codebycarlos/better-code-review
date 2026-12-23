// The one redraw loop (lib/loop.js), the layout check (content/anchors/layout.js) and the self-check stamp (content/selfcheck.js).
'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const H = require('./harness');
const index = require('./fixture-index.js');

const LOOP = fs.readFileSync(path.join(H.EXT, 'lib', 'loop.js'), 'utf8');
const OWN = '[class^="prr-"], [class*=" prr-"], [id^="prr-"], [data-prr-checks], [data-prr-check-note], [data-prr-chip]';
const fixture = (name) => fs.readFileSync(path.join(index.FIXTURES, name), 'utf8');

let ctx = null;
before(async () => { if (!H.skip) ctx = await H.launch(); });
after(async () => { if (ctx) await ctx.close(); });

async function alone(layout) {
  const page = await ctx.newPage();
  await page.setContent('<!doctype html><html><body><main id="github"></main></body></html>');
  await page.evaluate(([source, kind]) => {
    const html = document.documentElement;
    window.ran = { first: 0, second: 0, third: 0 };
    window.kind = kind;
    self.PRR = {
      config: { graceMs: 0, debounceMs: 20 }, flag: { on: true }, gate: { closed: false, layout: 'none', state: '', detail: '' },
      anchors: { layout: { kind: () => window.kind, left: () => 0 } },
      setState(state, detail) { html.dataset.prrState = state; html.dataset.prrDetail = detail || ''; },
      wake() {}
    };
    self.PRR.isOff = () => (self.PRR.flag.on !== true ? true : self.PRR.gate.closed);
    new Function(source)();
    const count = (name) => () => { if (!self.PRR.isOff()) window.ran[name] += 1; };
    self.PRR.loop.register('rows', count('third'));
    self.PRR.loop.register('checks', () => { window.ran.second += 1; throw new Error('the checks pass broke'); });
    self.PRR.loop.register('addressed', count('first'));
    self.PRR.loop.start();
  }, [LOOP, layout]);
  await page.waitForTimeout(100);
  return page;
}
const ran = (page) => page.evaluate(() => ({ ...window.ran, state: document.documentElement.dataset.prrState, detail: document.documentElement.dataset.prrDetail, layout: document.documentElement.dataset.prrLayout }));

test('passes run in the loop\'s order, and one that throws is recorded without stopping the others', { skip: H.skip }, async () => {
  const page = await alone('react');
  try {
    assert.deepEqual(await page.evaluate(() => self.PRR.loop.passes.map((p) => p.name)), ['addressed', 'checks', 'rows'], 'the order is the loop\'s, not the order they registered in');
    const first = await ran(page);
    assert.deepEqual([first.first, first.second, first.third], [1, 1, 1], 'the pass after the one that threw ran');
    assert.deepEqual([first.state, first.layout], ['pass-failed', 'react']);
    assert.match(first.detail, /^checks: Error: the checks pass broke/);
    await page.evaluate(() => document.getElementById('github').appendChild(document.createElement('p')));
    await page.waitForTimeout(150);
    const second = await ran(page);
    assert.deepEqual([second.first, second.second, second.third], [2, 2, 2], 'a change GitHub made runs every pass once more');
  } finally { await page.close(); }
});

test('a change the extension made to its own nodes starts no pass, and a label GitHub removed starts one', { skip: H.skip }, async () => {
  const page = await alone('classic');
  try {
    await page.evaluate(() => {
      const box = document.getElementById('github');
      const label = document.createElement('span');
      label.className = 'Label prr-label';
      const panel = document.createElement('div');
      panel.className = 'prr-under';
      const chip = document.createElement('span');
      chip.setAttribute('data-prr-chip', 'not-reviewed');
      const style = document.createElement('style');
      style.id = 'prr-chip-style';
      box.append(label, panel, chip, style);
      panel.appendChild(document.createElement('p'));
      panel.remove();
      chip.remove();
    });
    await page.waitForTimeout(150);
    assert.equal((await ran(page)).first, 1, 'no pass ran for our own nodes');
    await page.evaluate(() => document.querySelector('.prr-label').remove());
    await page.waitForTimeout(150);
    assert.equal((await ran(page)).first, 2, 'the label has to come back');
  } finally { await page.close(); }
});

test('the preview and unknown layouts close the gate: every pass cleans up, what is left is removed and the state says why', { skip: H.skip }, async () => {
  for (const [layout, state] of [['preview', 'preview-layout'], ['unknown', 'unknown-layout']]) {
    const page = await alone('react');
    try {
      await page.evaluate((kind) => {
        const left = document.createElement('div');
        left.className = 'prr-notice';
        document.body.appendChild(left);
        window.kind = kind;
        self.PRR.loop.schedule();
      }, layout);
      await page.waitForTimeout(150);
      const s = await ran(page);
      assert.deepEqual([s.first, s.third, s.layout], [1, 1, layout], 'no pass drew after the gate closed');
      assert.equal(await page.evaluate(() => document.querySelectorAll('.prr-notice').length), 0);
      assert.equal(await page.evaluate(() => self.PRR.gate.state), state);
    } finally { await page.close(); }
  }
});

const state = (page) => page.evaluate((own) => {
  const d = document.documentElement.dataset;
  return { layout: d.prrLayout, state: d.prrState, detail: d.prrDetail, selfcheck: d.prrSelfcheck ? JSON.parse(d.prrSelfcheck) : null, own: document.querySelectorAll(own).length };
}, OWN);
const routeOf = (file) => index.rows().find((row) => row.file === file).url;
const show = (file, url) => H.open(ctx, 'https://github.com' + (url || routeOf(file)), fixture(file));
const STATUSES = ['ok', 'none-here', 'failed'];
const honest = (found) => {
  const failed = found.surfaces.filter((s) => s.status === 'failed').map((s) => s.surface);
  const checked = found.surfaces.filter((s) => s.status === 'ok').map((s) => s.surface);
  return { ok: failed.length === 0, verified: failed.length === 0 && checked.length > 0, checked };
};

test('the react layout: the new Files changed captures are read as react and the passes draw', { skip: H.skip }, async () => {
  for (const file of ['capture-react-files.html', 'capture-react-files-panel.html', 'capture-react-comment-menu.html', 'capture-react-submit-dialog.html']) {
    const page = await show(file);
    try {
      const s = await state(page);
      assert.deepEqual([s.layout, s.selfcheck.layout], ['react', 'react'], file);
      assert.ok(!/-layout$/.test(s.state), file + ' ' + s.state);
    } finally { await page.close(); }
  }
});

test('the classic layout: the Conversation and Checks captures are read as classic and the passes draw', { skip: H.skip }, async () => {
  for (const file of ['capture-conversation.html', 'capture-checks.html']) {
    const page = await show(file);
    try {
      const s = await state(page);
      assert.deepEqual([s.layout, s.selfcheck.layout], ['classic', 'classic'], file);
      assert.ok(!/-layout$/.test(s.state), file + ' ' + s.state);
      if (file === 'capture-conversation.html') assert.ok(s.own > 0, file + ': something was drawn');
    } finally { await page.close(); }
  }
});

test('the preview layout (Conversation is named Overview): nothing is drawn and the state says preview-layout', { skip: H.skip }, async () => {
  const page = await show('preview-conversation.html');
  try {
    const first = await state(page);
    assert.deepEqual([first.layout, first.state, first.own], ['preview', 'preview-layout', 0]);
    assert.match(first.detail, /preview layout/);
    assert.deepEqual([first.selfcheck.ok, first.selfcheck.verified, first.selfcheck.checked], [true, false, []]);
    assert.ok(first.selfcheck.surfaces.length > 0);
    assert.deepEqual(first.selfcheck.surfaces.filter((s) => s.status !== 'none-here'), [], 'no surface is checked on the preview layout');
    await page.evaluate(() => { location.hash = '#understand'; document.body.appendChild(document.createElement('section')); });
    await page.waitForTimeout(600);
    const later = await state(page);
    assert.deepEqual([later.layout, later.state, later.own], ['preview', 'preview-layout', 0], 'a change to the page draws nothing either');
  } finally { await page.close(); }
});

test('an unknown layout: a pull request page where nothing is recognised reads loading, then unknown-layout, and nothing is drawn', { skip: H.skip }, async () => {
  const page = await H.open(ctx, 'https://github.com/owner/repo/pull/1/changes', '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>new</title></head><body><main><p>A layout nobody has seen.</p></main></body></html>');
  try {
    const first = await state(page);
    assert.deepEqual([first.layout, first.own], ['loading', 0]);
    await page.waitForFunction(() => document.documentElement.dataset.prrState === 'unknown-layout', null, { timeout: 15000 });
    const later = await state(page);
    assert.deepEqual([later.layout, later.own, later.selfcheck.layout, later.selfcheck.verified], ['unknown', 0, 'unknown', false]);
    assert.match(later.detail, /nothing on this pull request page was recognised/);
  } finally { await page.close(); }
});

test('every fixture is read as the layout INDEX.md names', { skip: H.skip }, async () => {
  // nothing on these two pages is recognised until the test that uses them opens a dialog or waits
  const later = ['submit-dialog.html', 'understand-nostrip.html'];
  const rows = index.rows().filter((row) => ['react', 'classic', 'preview'].includes(row.layout)).filter((row) => !later.includes(row.file));
  assert.ok(rows.length > 20, 'the fixtures the index lists: ' + rows.length);
  const wrong = [];
  for (const row of rows) {
    const page = await show(row.file, row.url);
    const s = await state(page);
    if (s.layout !== row.layout) wrong.push(row.file + ': ' + s.layout + ', the index says ' + row.layout);
    await page.close();
  }
  assert.deepEqual(wrong, []);
});

test('the self-check stamp: one answer for each surface, and verified is true only when one found something and none failed', { skip: H.skip }, async () => {
  const seen = {};
  for (const file of ['capture-react-files.html', 'capture-conversation.html', 'capture-checks.html', 'react-changes.html', 'preview-conversation.html']) {
    const page = await show(file);
    try {
      const found = (await state(page)).selfcheck;
      seen[file] = found;
      assert.deepEqual(found.surfaces.filter((s) => !STATUSES.includes(s.status)), [], file);
      assert.deepEqual(found.surfaces.filter((s) => typeof s.reason !== 'string' || !s.reason), [], file + ': every answer gives its reason');
      assert.deepEqual(found.surfaces.filter((s) => s.ok !== (s.status !== 'failed')), [], file);
      assert.deepEqual({ ok: found.ok, verified: found.verified, checked: found.checked }, honest(found), file);
    } finally { await page.close(); }
  }
  const names = (file) => seen[file].surfaces.map((s) => s.surface);
  ['rows', 'menus', 'pending', 'addressed rows', 'checks tab', 'check notes', 'reviewers row', 'submit help', 'walkthrough', 'file chips'].forEach((surface) => assert.ok(names('capture-react-files.html').includes(surface), surface));
  assert.deepEqual([seen['capture-react-files.html'].ok, seen['capture-react-files.html'].verified], [true, true], 'a real Files changed page with pending comments');
  const rows = seen['capture-react-files.html'].surfaces.find((s) => s.surface === 'rows');
  assert.deepEqual([rows.status, rows.pending], ['ok', 13]);
  assert.deepEqual([seen['capture-conversation.html'].ok, seen['capture-checks.html'].ok], [true, true]);
  const broken = seen['react-changes.html'];
  assert.deepEqual([broken.ok, broken.verified], [false, false], 'a surface that failed leaves the page unverified, whatever the others found');
  assert.equal(broken.surfaces.find((s) => s.surface === 'menus').status, 'failed');
});

test('a surface with nothing to check says none-here, never ok: no pending comment, and a page where the rows pass stops before its checks', { skip: H.skip }, async () => {
  const ROWS = ['rows', 'menus', 'pending'];
  const seen = {};
  for (const file of ['react-files.html', 'capture-checks.html', 'classic-conversation.html', 'capture-react-files.html', 'capture-conversation.html']) {
    const page = await show(file);
    try { seen[file] = await state(page); } finally { await page.close(); }
  }
  const of = (file) => ROWS.map((name) => seen[file].selfcheck.surfaces.find((s) => s.surface === name) || { surface: name, status: 'no answer', reason: '' });
  const statuses = (file) => of(file).map((s) => s.status);
  // the checks ran and found no pending comment
  assert.equal(seen['react-files.html'].state, 'no-comments');
  assert.deepEqual(statuses('react-files.html'), ['none-here', 'none-here', 'none-here']);
  // the rows pass stopped before its checks: the Checks tab is not a diff, and this Conversation tab has no review comment
  for (const [file, pageState] of [['capture-checks.html', 'idle'], ['classic-conversation.html', 'no-comments']]) {
    assert.equal(seen[file].state, pageState, file);
    assert.deepEqual(statuses(file), ['none-here', 'none-here', 'none-here'], file + ': each surface of the rows pass has an answer');
    assert.deepEqual(of(file).filter((s) => !s.reason.startsWith(pageState)), [], file + ': the reason is the state of the page');
    assert.deepEqual(seen[file].selfcheck.checked.filter((name) => ROWS.includes(name)), [], file);
    assert.deepEqual({ ok: seen[file].selfcheck.ok, verified: seen[file].selfcheck.verified, checked: seen[file].selfcheck.checked }, honest(seen[file].selfcheck), file);
  }
  // pending comments under Pending labels: all three were checked
  assert.deepEqual(statuses('capture-react-files.html'), ['ok', 'ok', 'ok']);
  assert.deepEqual(of('capture-react-files.html').map((s) => s.checked), [13, 13, 13]);
  // the Conversation tab draws no Pending label in a diff, so the labels check has nothing to read there
  const conversation = of('capture-conversation.html');
  assert.deepEqual(conversation.map((s) => s.status), ['ok', 'ok', 'none-here']);
  assert.deepEqual([conversation[2].labels, conversation[2].pending, conversation[2].checked], [0, 13, 0]);
});

const PANEL_LINES = [37, 14, 12, 11, 15, 19, 21, 32, 32, 41, 17, 87, 135];
function sources(files) {
  return 'self.PRR = { config: { graceMs: 0 }, version: "test", hooks: { selfcheck: [], actions: [], found: [], counter: [] } };\n' + files.map((file) => fs.readFileSync(path.join(H.EXT, file), 'utf8')).join('\n;\n');
}

test('the Comments side panel: each of the 13 cards gives its real line, and a card is matched by its comment id before its text', { skip: H.skip }, async () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(H.EXT, 'manifest.json'), 'utf8'));
  const anchors = manifest.content_scripts.flatMap((entry) => entry.js).filter((file) => file.startsWith('content/anchors/'));
  const page = await show('capture-react-files-panel.html');
  try {
    await page.evaluate('self.chrome = Object.assign(self.chrome || {}, { runtime: { getManifest: () => ({ version: "test" }), getURL: (f) => f } });\n' + sources(['lib/protocol.js', 'lib/render.js'].concat(anchors, 'content/decorate.js')));
    const got = await page.evaluate(() => {
      const C = self.PRR.anchors.comments, D = self.PRR.decorate;
      const all = C.all().filter(C.isPending);
      const cards = all.filter((c) => C.surface(c) === 'panel');
      const inDiff = all.filter((c) => C.surface(c) === 'diff');
      const read = (c) => ({ id: c.id, path: C.pathOf(c), line: C.lineOf(c), words: C.drawnText(c) });
      const label = (c) => Array.from(c.container.closest('article').querySelector('h2').children).map((n) => n.textContent.trim()).filter((t) => /^Line \d+$/.test(t)).join('|');
      // for each comment: one finding that knows its id and sits on another line, and one with the comment's own path, line and words
      const findings = cards.flatMap((c, k) => [
        { id: 'id' + k, comment_id: c.id, path: 'elsewhere.ts', line: 1, body: 'other words' },
        { id: 'text' + k, path: C.pathOf(c), line: C.lineOf(c), body: C.drawnText(c) }
      ]);
      const review = { review: { id: 'r', key: 'k' }, findings };
      const match = (c) => { const hit = D.match(c, review); return hit ? hit.by + ':' + hit.finding.id.replace(/\d+$/, '') : 'none'; };
      const withoutIds = { review: review.review, findings: findings.filter((f) => f.comment_id == null) };
      const byText = (c) => { const hit = D.match(c, withoutIds); return hit ? hit.by : 'none'; };
      return { cards: cards.map(read), diff: inDiff.map(read), labels: cards.map(label), matched: cards.concat(inDiff).map(match), text: cards.map(byText) };
    });
    assert.equal(got.cards.length, 13);
    assert.deepEqual(got.cards.map((c) => 'Line ' + c.line), got.labels, 'the line is the one the card prints after its path');
    assert.deepEqual(got.cards.filter((c) => c.line === 0), []);
    const lineInDiff = new Map(got.diff.map((c) => [c.id, c.line]));
    assert.deepEqual(got.cards.map((c) => c.line), got.cards.map((c) => lineInDiff.get(c.id)), 'the same comment in the diff sits on the same line');
    assert.deepEqual(got.cards.map((c) => c.line), PANEL_LINES);
    assert.deepEqual(Array.from(new Set(got.matched)), ['id:id'], 'the finding that names the comment id wins over the one with the same path, line and words');
    assert.deepEqual(Array.from(new Set(got.text)), ['text'], 'with no id to go by, a card is matched by its path, line and words: the line is right');
  } finally { await page.close(); }
});
