// Selector coverage: each anchor in content/anchors/ runs against every page that fixtures/INDEX.md lists for its surface.
// The pages in the repo are made up or cut down, so a pass says the anchors read that markup, not that GitHub still draws it.
// A surface or a candidate that no page holds fails here unless coverage-gaps.json lists it with a reason.
'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const H = require('./harness.ts');
const capture = require('./capture.ts');
const index = require('./fixture-index.ts');

const ANCHORS = path.join(H.EXT, 'content', 'anchors');
const GAPS = JSON.parse(fs.readFileSync(path.join(__dirname, 'coverage-gaps.json'), 'utf8'));
const SURFACES = {
  'page kind': 'page.js', tabs: 'tabs.js', 'submit button': 'submit.js', 'submit dialog': 'submit.js', 'file headers': 'files.js', hunks: 'hunks.js',
  description: 'description.js', reviewers: 'reviewers.js', 'checks list': 'checks.js', 'checks pane': 'checks.js',
  'comments in the diff': 'comments.js', 'comments in the panel': 'comments.js', 'comments on the conversation': 'comments.js',
  'pending comments': 'comments.js', 'pending labels': 'comments.js', 'comment header': 'comments.js', 'comment menu button': 'comments.js',
  'comment pending label': 'comments.js', 'comment path': 'comments.js', 'comment line': 'comments.js',
  'panel comment path': 'comments.js', 'panel comment line': 'comments.js', 'tab links': 'tabs.js', 'selected tab': 'tabs.js', 'conversation tab': 'tabs.js',
  'submit counter': 'submit.js', 'submit summary box': 'submit.js', 'file header path': 'files.js', 'file header hash': 'files.js',
  'reviewers form': 'reviewers.js', 'checks rows': 'checks.js', 'checks jobs': 'checks.js', 'checks row template': 'checks.js',
  'checks head commit': 'checks.js', 'files head commit': 'page.js', 'page layout': 'layout.js',
  'actions place': 'header.js', 'first file': 'header.js', 'unfinished total': 'unfinished.js', 'your review': 'timeline.js', 'resolve button': 'resolve.js'
};
const PROBED_LISTS = ['checks.candidates', 'description.candidates', 'files.candidates', 'hunks.candidates', 'reviewers.candidates', 'submit.candidates',
  'submit.dialogCandidates', 'tabs.candidates'];

function anchorSource() {
  const manifest = JSON.parse(fs.readFileSync(path.join(H.EXT, 'manifest.json'), 'utf8'));
  const files = manifest.content_scripts.flatMap((entry: any) => entry.js).filter((file: any) => file.startsWith('content/anchors/'));
  return 'self.PRR = { config: { graceMs: 0 } };\n' + files.map((file: any) => fs.readFileSync(path.join(H.EXT, file), 'utf8')).join('\n;\n');
}

async function probe(paths: any) {
  const A = self.PRR.anchors;
  const C = A.comments;
  await C.learnPaths(paths);
  const all = C.all();
  const pending = all.filter(C.isPending);
  const listed = (scan: any) => ({ count: scan.elements.length, tried: scan.tried });
  const counted = (count: any) => ({ count, tried: [] });
  const on = (name: string) => counted(all.filter((c) => C.surface(c) === name).length);
  const drawn = (c: any, where: any) => (where ? C.surface(c) === where : true);
  const having = (read: any, where?: any) => counted(pending.filter((c) => drawn(c, where)).filter((c) => Boolean(read(c))).length);
  const isList = (value: any) => (Array.isArray(value) ? value.every((item) => Array.isArray(item)) : false);
  const lists = Object.keys(A).flatMap((name) => Object.keys(Object((A as any)[name])).filter((key) => isList((A as any)[name][key])).map((key) => name + '.' + key));
  const one = (value: any) => counted(value ? 1 : 0);
  const strip = A.tabs.find().elements[0];
  const button = A.submit.find().elements[0];
  const dialog = A.submit.dialog().elements[0];
  const list = A.checks.find().elements[0];
  const headers = A.files.find().elements;
  const block = A.reviewers.find().elements[0];
  const surfaces = {
    'page kind': counted(A.pageKind() === 'unknown' ? 0 : 1), tabs: listed(A.tabs.find()), 'submit button': listed(A.submit.find()),
    'submit dialog': listed(A.submit.dialog()), 'file headers': listed(A.files.find()), hunks: listed(A.hunks.find()),
    description: listed(A.description.find()), reviewers: listed(A.reviewers.find()), 'checks list': listed(A.checks.find()),
    'checks pane': listed(A.checks.pane()), 'comments in the diff': on('diff'), 'comments in the panel': on('panel'),
    'comments on the conversation': on('conversation'), 'pending comments': counted(pending.length),
    'pending labels': counted(C.pendingLabels().length), 'comment header': having(C.header), 'comment menu button': having(C.kebab),
    'comment pending label': having(C.pendingLabel), 'comment path': having(C.pathOf), 'comment line': having(C.lineOf),
    'panel comment path': having(C.pathOf, 'panel'), 'panel comment line': having(C.lineOf, 'panel'),
    'tab links': counted(A.tabs.links(strip).length), 'selected tab': one(A.tabs.selected(strip)), 'conversation tab': one(A.tabs.conversation(strip)),
    'submit counter': one(A.submit.counter(button)), 'submit summary box': one(A.submit.box(dialog)),
    'file header path': counted(headers.filter((h) => A.files.pathOf(h)).length), 'file header hash': counted(headers.filter((h) => A.files.shaOf(h)).length),
    'reviewers form': one(block ? A.reviewers.mountPoint(block).after : null), 'checks rows': counted(A.checks.rows(list).length),
    'checks jobs': counted(A.checks.jobs(list).length), 'checks row template': one(A.checks.rowTemplate(list).list),
    'checks head commit': one(A.checks.head()), 'files head commit': one(A.head()), 'page layout': one(['react', 'classic', 'preview'].includes(A.layout.kind())),
    'actions place': one(A.header.actions()), 'first file': one(A.header.firstFile()), 'unfinished total': one(A.unfinished.total() !== null),
    'your review': one(A.timeline.myReview((({ owner: 'owner', repo: 'repo', pr: '1' }) as any), A.reviewers.userLogin())),
    'resolve button': counted(Array.from(document.querySelectorAll('.review-thread-component, [data-testid="review-thread"]')).filter((card) => A.resolve.state(card)).length)
  };
  const html = document.documentElement;
  return { surfaces, lists, kind: A.pageKind(), selfcheck: html.getAttribute('data-prr-selfcheck'), state: html.getAttribute('data-prr-state') };
}

const proving = index.rows().filter((row: any) => row.surfaces.length > 0);
const seen = {};
let ctx: any = null;
before(async () => {
  if (H.skip) return;
  ctx = await H.launch();
  const source = anchorSource();
  for (const row of proving) {
    const text = fs.readFileSync(path.join(index.FIXTURES, row.file), 'utf8');
    const meta = row.kind === 'capture' ? capture.parse(text).meta : { route: row.url, paths: -1 };
    const page = await H.open(ctx, 'https://github.com' + meta.route, text);
    await page.evaluate(source);
    const paths = Array.from({ length: Number(meta.paths) + 1 }, (unused, k) => capture.pathFor(k));
    (seen as any)[row.file] = await page.evaluate(probe, paths);
    await page.close();
  }
});
after(async () => { if (ctx) await ctx.close(); });

const claimsOf = (surface: any) => proving.filter((row: any) => row.surfaces.includes(surface)).map((row: any) => row.file);
const stale = (listed: any, live: any) => Object.keys(listed).filter((key) => !live.includes(key));

test('INDEX.md claims only surfaces this spec probes, and every anchor file has a probe', { skip: H.skip }, () => {
  const unknown = proving.flatMap((row: any) => row.surfaces.filter((s: any) => !Object.hasOwn(SURFACES, s)).map((s: any) => row.file + ': ' + s));
  assert.deepEqual(unknown, [], 'a surface in INDEX.md that this spec does not know');
  const files = fs.readdirSync(ANCHORS).filter((file: any) => file.endsWith('.js'));
  assert.deepEqual(files.filter((file: any) => !Object.values(SURFACES).includes(file)), [], 'an anchor file with no probe in this spec');
});

test('every candidate list in content/anchors is probed', { skip: H.skip }, () => {
  const lists = Array.from(new Set(Object.values(seen).flatMap((result) => (result as any).lists))).sort();
  assert.deepEqual(lists, PROBED_LISTS, 'the named candidate lists the anchors hold differ from the lists this spec runs');
});

test('a claimed surface is found on its page', { skip: H.skip }, (t: import('node:test').TestContext) => {
  const found = (file: any) => Object.entries((seen as any)[file].surfaces).filter(([, hit]) => (hit as any).count > 0).map(([name, hit]) => name + ' ' + (hit as any).count);
  proving.forEach((row: any) => t.diagnostic(row.file + ' (' + (seen as any)[row.file].kind + ', ' + (seen as any)[row.file].state + '): ' + found(row.file).join(', ')));
  const missing = proving.flatMap((row: any) => row.surfaces.filter((s: any) => (seen as any)[row.file].surfaces[s].count === 0).map((s: any) => row.file + ': ' + s));
  const open = missing.filter((key: any) => !Object.hasOwn(GAPS.missing, key));
  assert.deepEqual(open, [], 'the anchor finds nothing on a page that claims its surface');
  assert.deepEqual(stale(GAPS.missing, missing), [], 'tests/browser/coverage-gaps.json lists a missing surface that is now found: remove the entry');
});

test('every surface has a page that holds it', { skip: H.skip }, () => {
  const bare = Object.keys(SURFACES).filter((surface) => claimsOf(surface).length === 0);
  const open = bare.filter((surface) => !Object.hasOwn(GAPS.surfaces, surface));
  assert.deepEqual(open, [], 'no page claims this surface, so nothing runs its anchor');
  assert.deepEqual(stale(GAPS.surfaces, bare), [], 'tests/browser/coverage-gaps.json lists a surface that a page now claims: remove the entry');
});

test('every candidate finds something on some page', { skip: H.skip }, (t: import('node:test').TestContext) => {
  const hits = new Map();
  Object.values(seen).forEach((result) => Object.keys((result as any).surfaces).forEach((surface) => (result as any).surfaces[surface].tried.forEach((tried: any) => {
    const key = surface + ': ' + tried.by;
    hits.set(key, Number(hits.get(key) ?? 0) + tried.count);
  })));
  const unproven = Array.from(hits.keys()).filter((key) => hits.get(key) === 0).sort();
  const open = unproven.filter((key) => !Object.hasOwn(GAPS.candidates, key));
  t.diagnostic(unproven.length + ' of ' + hits.size + ' candidates are on no page: ' + unproven.join(' ; '));
  assert.deepEqual(open, [], 'a candidate that no page holds, and no reason given');
  assert.deepEqual(stale(GAPS.candidates, unproven), [], 'tests/browser/coverage-gaps.json lists a candidate that a page now holds: remove the entry');
});

test('every gap gives a reason', () => {
  const entries = ['missing', 'surfaces', 'candidates', 'selfcheck'].flatMap((group) => Object.entries(GAPS[group]));
  assert.deepEqual(entries.filter(([, reason]) => String(reason).trim().length < 20).map(([key]) => key), []);
});

test('the extension passes its own self-check on each page with comments', { skip: H.skip }, () => {
  const failed = proving.filter((row: any) => (seen as any)[row.file].surfaces['pending comments'].count > 0)
    .filter((row: any) => JSON.parse(String((seen as any)[row.file].selfcheck)).ok !== true).map((row: any) => row.file);
  const open = failed.filter((file: any) => !Object.hasOwn(GAPS.selfcheck, file));
  assert.deepEqual(open, [], 'data-prr-selfcheck is not ok on a fixture page');
  assert.deepEqual(stale(GAPS.selfcheck, failed), [], 'tests/browser/coverage-gaps.json lists a self-check failure that now passes: remove the entry');
});
