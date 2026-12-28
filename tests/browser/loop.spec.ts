// The one redraw loop (lib/loop.js), the layout check (content/anchors/layout.js) and the self-check stamp (content/selfcheck.js).
'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const H = require('./harness.ts');
const index = require('./fixture-index.ts');

const LOOP = fs.readFileSync(path.join(H.EXT, 'lib', 'loop.js'), 'utf8');
const OWN = '[class^="prr-"], [class*=" prr-"], [id^="prr-"], [data-prr-checks], [data-prr-check-note], [data-prr-chip]';
const fixture = (name: string) => fs.readFileSync(path.join(index.FIXTURES, name), 'utf8');

let ctx: any = null;
before(async () => { if (!H.skip) ctx = await H.launch(); });
after(async () => { if (ctx) await ctx.close(); });

async function alone(layout: any) {
  const page = await ctx.newPage();
  await page.setContent('<!doctype html><html><body><main id="github"></main></body></html>');
  await page.evaluate(([source, kind]: any) => {
    const html = document.documentElement;
    (window as any).ran = { first: 0, second: 0, third: 0 };
    (window as any).kind = kind;
    (self as any).PRR = {
      config: { graceMs: 0, debounceMs: 20 } as any, flag: { on: true }, gate: { closed: false, layout: 'none', state: '', detail: '' },
      anchors: { layout: { kind: () => (window as any).kind, left: () => 0 } } as any,
      setState(state: any, detail: any) { html.dataset.prrState = state; html.dataset.prrDetail = detail || ''; },
      wake() {}
    };
    self.PRR.isOff = () => (self.PRR.flag.on !== true ? true : self.PRR.gate.closed);
    new Function(source)();
    const count = (name: string) => () => { if (!self.PRR.isOff()) (window as any).ran[name] += 1; };
    self.PRR.loop.register('rows', count('third'));
    self.PRR.loop.register('checks', () => { (window as any).ran.second += 1; throw new Error('the checks pass broke'); });
    self.PRR.loop.register('addressed', count('first'));
    self.PRR.loop.start();
  }, [LOOP, layout]);
  await page.waitForTimeout(100);
  return page;
}
const ran = (page: import('playwright').Page) => page.evaluate(() => ({ ...(window as any).ran, state: document.documentElement.dataset.prrState, detail: document.documentElement.dataset.prrDetail, layout: document.documentElement.dataset.prrLayout }));

test('passes run in the loop\'s order, and one that throws is recorded without stopping the others', { skip: H.skip }, async () => {
  const page = await alone('react');
  try {
    assert.deepEqual(await page.evaluate(() => self.PRR.loop.passes.map((p) => p.name)), ['addressed', 'checks', 'rows'], 'the order is the loop\'s, not the order they registered in');
    const first = await ran(page);
    assert.deepEqual([first.first, first.second, first.third], [1, 1, 1], 'the pass after the one that threw ran');
    assert.deepEqual([first.state, first.layout], ['pass-failed', 'react']);
    assert.match(first.detail, /^checks: Error: the checks pass broke/);
    await page.evaluate(() => document.getElementById('github')!.appendChild(document.createElement('p')));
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
      box!.append(label, panel, chip, style);
      panel.appendChild(document.createElement('p'));
      panel.remove();
      chip.remove();
    });
    await page.waitForTimeout(150);
    assert.equal((await ran(page)).first, 1, 'no pass ran for our own nodes');
    await page.evaluate(() => document.querySelector('.prr-label')!.remove());
    await page.waitForTimeout(150);
    assert.equal((await ran(page)).first, 2, 'the label has to come back');
  } finally { await page.close(); }
});

test('a new body starts a pass, and what goes in the head does not', { skip: H.skip }, async () => {
  const page = await alone('classic');
  try {
    await page.evaluate(() => { document.head.append(document.createElement('style')); document.title = 'Another title'; });
    await page.waitForTimeout(150);
    assert.equal((await ran(page)).first, 1);
    await page.evaluate(() => { document.body.replaceWith(document.body.cloneNode(true)); });
    await page.waitForTimeout(150);
    const swapped = (await ran(page)).first;
    assert.equal(swapped, 2);
    await page.evaluate(() => document.getElementById('github')!.append(document.createElement('p')));
    await page.waitForTimeout(150);
    assert.equal((await ran(page)).first, 3, 'the new body is still followed');
  } finally { await page.close(); }
});

test('the unknown layout closes the gate: every pass cleans up, what is left is removed and the state says why', { skip: H.skip }, async () => {
  for (const [layout, state] of [['unknown', 'unknown-layout']]) {
    const page = await alone('react');
    try {
      await page.evaluate((kind: string) => {
        const left = document.createElement('div');
        left.className = 'prr-notice';
        document.body.appendChild(left);
        (window as any).kind = kind;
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

const state = (page: import('playwright').Page) => page.evaluate((own: any) => {
  const d = document.documentElement.dataset;
  return { layout: d.prrLayout, state: d.prrState, detail: d.prrDetail, selfcheck: d.prrSelfcheck ? JSON.parse(d.prrSelfcheck) : null, own: document.querySelectorAll(own).length };
}, OWN);
const routeOf = (file: string) => index.rows().find((row: any) => row.file === file).url;
const show = (file: string, url?: string) => H.open(ctx, 'https://github.com' + (url || routeOf(file)), fixture(file));
const STATUSES = ['ok', 'none-here', 'failed'];
const honest = (found: any) => {
  const failed = found.surfaces.filter((s: any) => s.status === 'failed').map((s: any) => s.surface);
  const checked = found.surfaces.filter((s: any) => s.status === 'ok').map((s: any) => s.surface);
  return { ok: failed.length === 0, verified: failed.length === 0 && checked.length > 0, checked };
};

test('the react layout: the new Files changed pages are read as react and the passes draw', { skip: H.skip }, async () => {
  for (const file of ['react-files.html', 'react-menu-files.html', 'react-pending-real.html', 'react-inline-reply.html']) {
    const page = await show(file);
    try {
      const s = await state(page);
      assert.deepEqual([s.layout, s.selfcheck.layout], ['react', 'react'], file);
      assert.ok(!/-layout$/.test(s.state!), file + ' ' + s.state);
    } finally { await page.close(); }
  }
});

test('the classic layout: the Conversation and Checks pages are read as classic and the passes draw', { skip: H.skip }, async () => {
  for (const file of ['classic-menu-conversation.html', 'checks-page.html']) {
    const page = await show(file);
    try {
      const s = await state(page);
      assert.deepEqual([s.layout, s.selfcheck.layout], ['classic', 'classic'], file);
      assert.ok(!/-layout$/.test(s.state!), file + ' ' + s.state);
      if (file === 'classic-menu-conversation.html') assert.ok(s.own > 0, file + ': something was drawn');
    } finally { await page.close(); }
  }
});

test('the preview layout (Conversation is named Overview) is drawn on like any other', { skip: H.skip }, async () => {
  const page = await show('preview-conversation.html');
  try {
    const first = await state(page);
    assert.equal(first.layout, 'preview');
    assert.notEqual(first.state, 'preview-layout');
  } finally { await page.close(); }
});

test('someone who turned the Overview preview on keeps the extension on Files changed', { skip: H.skip }, async () => {
  const usual = fixture('react-changes.html');
  const strip = '<nav class="prc-UnderlineNav-UnderlineWrapper-GWONT" aria-label="Pull request"><a href="/owner/repo/pull/1">Overview</a><a href="/owner/repo/pull/1/changes" aria-current="page">Files changed</a></nav>';
  const opted = usual.replace(/<nav[^>]*aria-label="Pull request navigation"[\s\S]*?<\/nav>/, strip);
  assert.notEqual(opted, usual, 'the tab strip was replaced');
  const drawn = [];
  for (const html of [usual, opted]) {
    const page = await H.open(ctx, 'https://github.com/owner/repo/pull/1/changes', html);
    try {
      await page.waitForTimeout(600);
      const now = await state(page);
      assert.equal(now.layout, 'react');
      drawn.push(now.own);
    } finally { await page.close(); }
  }
  assert.ok(drawn[0] > 0);
  assert.equal(drawn[1], drawn[0]);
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
  const rows = index.rows().filter((row: any) => ['react', 'classic', 'preview'].includes(row.layout)).filter((row: any) => !later.includes(row.file));
  assert.ok(rows.length >= 18, 'the fixtures the index lists: ' + rows.length);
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
  const seen: any = {};
  for (const file of ['react-menu-files.html', 'classic-menu-conversation.html', 'checks-page.html', 'react-changes.html', 'preview-conversation.html']) {
    const page = await show(file);
    try {
      const found = (await state(page)).selfcheck;
      seen[file] = found;
      assert.deepEqual(found.surfaces.filter((s: any) => !STATUSES.includes(s.status)), [], file);
      assert.deepEqual(found.surfaces.filter((s: any) => typeof s.reason !== 'string' || !s.reason), [], file + ': every answer gives its reason');
      assert.deepEqual(found.surfaces.filter((s: any) => s.ok !== (s.status !== 'failed')), [], file);
      assert.deepEqual({ ok: found.ok, verified: found.verified, checked: found.checked }, honest(found), file);
    } finally { await page.close(); }
  }
  const names = (file: string) => seen[file].surfaces.map((s: any) => s.surface);
  ['pending', 'checks tab', 'check notes', 'reviewers row', 'submit help'].forEach((surface) => assert.ok(names('react-menu-files.html').includes(surface), surface));
  assert.deepEqual([seen['react-menu-files.html'].ok, seen['react-menu-files.html'].verified], [true, true], 'a Files changed page with pending comments');
  const rows = seen['react-menu-files.html'].surfaces.find((s: any) => s.surface === 'pending');
  assert.deepEqual([rows.status, rows.pending], ['ok', 1]);
  // cut down too: it has a check list and no jobs for the notes to label
  assert.deepEqual(seen['checks-page.html'].surfaces.filter((s: any) => s.status === 'failed').map((s: any) => s.surface), ['check notes']);
  const broken = seen['checks-page.html'];
  assert.deepEqual([broken.ok, broken.verified], [false, false], 'a surface that failed leaves the page unverified, whatever the others found');
});

test('a surface with nothing to check says none-here, never ok: no pending comment, and a page where the rows pass stops before its checks', { skip: H.skip }, async () => {
  const ROWS = ['pending'];
  const seen: any = {};
  for (const file of ['react-files.html', 'checks-page.html', 'classic-conversation.html', 'react-menu-files.html', 'classic-menu-conversation.html']) {
    const page = await show(file);
    try { seen[file] = await state(page); } finally { await page.close(); }
  }
  const of = (file: string) => ROWS.map((name) => seen[file].selfcheck.surfaces.find((s: any) => s.surface === name) || { surface: name, status: 'no answer', reason: '' });
  const statuses = (file: string) => of(file).map((s) => s.status);
  // the checks ran and found no pending comment
  assert.equal(seen['react-files.html'].state, 'no-comments');
  assert.deepEqual(statuses('react-files.html'), ['none-here']);
  // the rows pass stopped before its checks: the Checks tab is not a diff, and this Conversation tab has no review comment
  for (const [file, pageState] of [['checks-page.html', 'idle'], ['classic-conversation.html', 'no-comments']]) {
    assert.equal(seen[file].state, pageState, file);
    assert.deepEqual(statuses(file), ['none-here'], file + ': each surface of the rows pass has an answer');
    assert.deepEqual(of(file).filter((s) => !s.reason.startsWith(pageState)), [], file + ': the reason is the state of the page');
    assert.deepEqual(seen[file].selfcheck.checked.filter((name: string) => ROWS.includes(name)), [], file);
    assert.deepEqual({ ok: seen[file].selfcheck.ok, verified: seen[file].selfcheck.verified, checked: seen[file].selfcheck.checked }, honest(seen[file].selfcheck), file);
  }
  // pending comments under Pending labels were checked
  assert.deepEqual(statuses('react-menu-files.html'), ['ok']);
  assert.deepEqual(of('react-menu-files.html').map((s) => s.checked), [2]);
  // the Conversation tab draws no Pending label in a diff, so the labels check has nothing to read there
  const conversation = of('classic-menu-conversation.html');
  assert.deepEqual(conversation.map((s) => s.status), ['none-here']);
  assert.deepEqual([conversation[0].labels, conversation[0].pending, conversation[0].checked], [0, 1, 0]);
});

const PANEL_LINES = [37, 14, 12, 11, 15, 19, 21, 32, 32, 41, 17, 87, 135];
function sources(files: any) {
  return 'self.PRR = { config: { graceMs: 0 }, version: "test", hooks: { selfcheck: [], actions: [], found: [], counter: [] } };\n' + files.map((file: string) => fs.readFileSync(path.join(H.EXT, file), 'utf8')).join('\n;\n');
}

test('the Comments side panel: each of 13 cards gives the line it prints', { skip: H.skip }, async () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(H.EXT, 'manifest.json'), 'utf8'));
  const anchors = manifest.content_scripts.flatMap((entry: any) => entry.js).filter((file: string) => file.startsWith('content/anchors/'));
  const page = await show('react-menu-files.html');
  try {
    await page.evaluate('self.chrome = Object.assign(self.chrome || {}, { runtime: { getManifest: () => ({ version: "test" }), getURL: (f) => f } });\n' + sources(['lib/protocol.js', 'lib/render.js'].concat(anchors)));
    await page.evaluate((lines: any) => {
      const card = document.querySelector('[id^="paneldiscussion_r"]')!.closest('article');
      lines.forEach((line: number, k: any) => {
        const copy = card!.cloneNode(true);
        (copy as HTMLElement).querySelectorAll('[class^="prr-"], [class*=" prr-"]').forEach((n: any) => n.remove());
        const box = (copy as HTMLElement).querySelector('[id^="paneldiscussion_r"]');
        box!.id = 'paneldiscussion_r' + (900001 + k);
        box!.setAttribute('data-marker-navigation-comment-id', 'PRRC_made_up_' + k);
        Array.from((copy as HTMLElement).querySelector('h2')!.children).find((n) => /^Lines? \d/.test(n.textContent.trim()))!.textContent = 'Line ' + line;
        card!.parentElement!.insertBefore(copy, card);
      });
      card!.remove();
    }, PANEL_LINES);
    const got = await page.evaluate(() => {
      const C = self.PRR.anchors.comments;
      const all = C.all().filter(C.isPending);
      const cards = all.filter((c) => C.surface(c) === 'panel');
      const inDiff = all.filter((c) => C.surface(c) === 'diff');
      const read = (c: any) => ({ id: c.id, path: C.pathOf(c), line: C.lineOf(c), words: C.drawnText(c) });
      const label = (c: any) => Array.from(c.container.closest('article').querySelector('h2').children).map((n: any) => n.textContent.trim()).filter((t) => /^Line \d+$/.test(t)).join('|');
      return { cards: cards.map(read), diff: inDiff.map(read), labels: cards.map(label) };
    });
    assert.equal(got.cards.length, 13);
    assert.deepEqual(got.cards.map((c: any) => 'Line ' + c.line), got.labels, 'the line is the one the card prints after its path');
    assert.deepEqual(got.cards.filter((c: any) => c.line === 0), []);
    assert.deepEqual(got.cards.map((c: any) => c.line), PANEL_LINES);
    assert.equal(got.diff.length, 1);
    assert.ok(got.cards.every((c: any) => c.path && c.path === got.cards[0].path), 'each card reads the path in its heading');
  } finally { await page.close(); }
});

test('a page that never stops changing is still drawn', { skip: H.skip }, async () => {
  const page = await alone('react');
  try {
    await page.evaluate(() => {
      self.PRR.config.debounceMs = 150;
      (window as any).noise = setInterval(() => document.body.appendChild(document.createElement('i')), 30);
    });
    const from = (await page.evaluate(() => (window as any).ran.first));
    await page.waitForTimeout(1600);
    assert.ok(await page.evaluate(() => (window as any).ran.first) > from);
  } finally { await page.close(); }
});
