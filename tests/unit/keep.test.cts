// Storage, two tabs writing at once, the size limit, and the editor link.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// chrome.storage.local, which answers late, as the real one does
function storage(held: any = {}) {
  const copy = (value: any) => JSON.parse(JSON.stringify(value));
  const later = () => new Promise((resolve) => setImmediate(resolve));
  return {
    held,
    async get(key: any) { await later(); if (key === null) return copy(held); return copy(Object.fromEntries([].concat(key).filter((k) => k in held).map((k) => [k, held[k]]))); },
    async set(items: any) { await later(); Object.assign(held, copy(items)); },
    async remove(key: any) { await later(); delete held[key]; },
    async clear() { await later(); Object.keys(held).forEach((key) => delete held[key]); }
  };
}

// one browser context: an extension page or the worker. Contexts given the same store and locks act as two tabs.
function context(local: any, navigator?: any) {
  const page: any = { chrome: { storage: { local } }, navigator, TextEncoder };
  page.self = page;
  vm.createContext(page);
  ['settings.js', 'marks.js', 'keep.js', 'data.js', 'editor-link.js'].forEach((file) => vm.runInContext(fs.readFileSync(path.join(__dirname, '..', '..', 'extension', 'lib', file), 'utf8'), page));
  return page;
}
function sharedLocks() {
  let queue = Promise.resolve();
  return { locks: { request(name: any, work: any) { const done = queue.then(work); queue = done.catch(() => {}); return done; } } };
}
const plain = (value: any) => JSON.parse(JSON.stringify(value));
const fresh = () => context(storage());
const PR = { owner: 'Acme', repo: 'widgets', pr: 7 };
const at = (node_id: any, more: any) => Object.assign({}, PR, { node_id }, more);

test('a status and a draft are kept and read back, whatever the case of the repository', async () => {
  const { PRR_KEEP: keep } = fresh();
  assert.deepEqual(plain(await keep.save(at('PRRC_a', { status: 'ready' }))), { node_id: 'PRRC_a', status: 'ready' });
  await keep.saveDraft(at('PRRC_a', { text: ' Done.\r\n<!-- ai-pr-review x --> ' }));
  const lower = { owner: 'acme', repo: 'widgets', pr: '7' };
  assert.deepEqual(plain(await keep.shown(lower)), { PRRC_a: { status: 'ready' } });
  assert.equal((await keep.drafts(lower)).drafts.PRRC_a.text, 'Done.');
});

test('clearing everything removes the entry and then the pull request', async () => {
  const page: any = fresh();
  await page.PRR_KEEP.save(at('PRRC_a', { status: 'ready' }));
  await page.PRR_KEEP.save(at('PRRC_a', { status: null }));
  // only the note of when it was removed stays
  assert.deepEqual(Object.keys(page.chrome.storage.local.held), [page.PRR_KEEP.CLEARED]);
});

test('what was kept under a comment number moves to its id and loses nothing', async () => {
  const { PRR_KEEP: keep } = fresh();
  await keep.save(at('11', { status: 'ready' }));
  await keep.saveDraft(at('11', { text: 'draft' }));
  await keep.save(at('22', { status: 'ready' }));
  await keep.adopt(PR, [{ id: 11, node_id: 'PRRC_a' }, { id: 22, node_id: 'PRRC_b' }]);
  const shown = plain(await keep.shown(PR));
  assert.deepEqual(Object.keys(shown).sort(), ['PRRC_a', 'PRRC_b']);
  assert.deepEqual(shown.PRRC_a, { status: 'ready' });
  assert.deepEqual(shown.PRRC_b, { status: 'ready' });
  assert.equal((await keep.drafts(PR)).drafts.PRRC_a.text, 'draft');
});

test('what is not usable is refused', async () => {
  const { PRR_KEEP: keep } = fresh();
  for (const fields of [at('PRRC_a', { status: 'done' }), at('PRRC_a', {}), at('__proto__', { status: 'ready' }),
    at('a b', { status: 'ready' }), { owner: '..', repo: '..', pr: 1, node_id: 'a', status: 'ready' }]) {
    await assert.rejects(async () => keep.save(fields), { state: 'bad-message' });
  }
});

test('two tabs writing at once keep both writes', async () => {
  const local = storage(), navigator = sharedLocks();
  const one = (context(local, navigator) as any).PRR_KEEP, two = (context(local, navigator) as any).PRR_KEEP;
  await Promise.all([one.save(at('PRRC_a', { status: 'ready' })), two.save(at('PRRC_b', { status: 'improve' })), one.saveDraft(at('PRRC_b', { text: 'd' }))]);
  assert.deepEqual(plain(await one.shown(PR)), { PRRC_a: { status: 'ready' }, PRRC_b: { status: 'improve' } });
  assert.equal((await two.drafts(PR)).drafts.PRRC_b.text, 'd');
});

test('a full store refuses to grow with a plain message, and still lets you remove', async () => {
  const page: any = fresh();
  await page.PRR_KEEP.save(at('PRRC_a', { status: 'ready' }));
  page.chrome.storage.local.held.filler = 'x'.repeat(page.PRR_KEEP.LIMIT);
  await assert.rejects(page.PRR_KEEP.save(at('PRRC_b', { status: 'ready' })), { state: 'storage-full', message: /delete your data in Preferences/ });
  await page.PRR_KEEP.save(at('PRRC_a', { status: null }));
  assert.deepEqual(plain(await page.PRR_KEEP.shown(PR)), {});
});

test('the link of each editor, with the path encoded', () => {
  const { PRR_EDITOR: editor } = fresh();
  const build = (name: any, more?: any) => editor.build(Object.assign({ editor: name, folder: '/home/a b/code/', path: 'src/#x?.ts', line: 12 }, more));
  assert.equal(build('vscode'), 'vscode://file/home/a%20b/code/src/%23x%3F.ts:12');
  assert.equal(build('cursor'), 'cursor://file/home/a%20b/code/src/%23x%3F.ts:12');
  assert.equal(build('zed', { line: null }), 'zed://file/home/a%20b/code/src/%23x%3F.ts:1');
  assert.equal(build('jetbrains'), 'idea://open?file=/home/a%20b/code/src/%23x%3F.ts&line=12');
  assert.equal(build('custom', { link: 'my-ed://o?f={path}&l={line}' }), 'my-ed://o?f=/home/a%20b/code/src/%23x%3F.ts&l=12');
  assert.equal(build('vscode', { folder: 'C:\\code\\w', path: 'a.ts' }), 'vscode://file/C:/code/w/a.ts:12');
});

test('a path that leaves the folder, a relative folder and a dangerous scheme are refused', () => {
  const { PRR_EDITOR: editor } = fresh();
  const build = (more: any) => editor.build(Object.assign({ editor: 'vscode', folder: '/code', path: 'a.ts', line: 1 }, more));
  for (const bad of ['../a', 'a/../b', '/etc/passwd', 'a\\..\\b', '', 'a//b']) assert.throws(() => build({ path: bad }), /cannot be opened/);
  for (const bad of ['code', '~/code', '/code/../x', '']) assert.throws(() => build({ folder: bad }));
  for (const link of ['javascript:{path}', 'JavaScript:{path}', 'data:{path}', 'file://{path}', 'https://x/{path}', '{path}', 'ed://no-path', 'ed://a b{path}']) {
    assert.throws(() => build({ editor: 'custom', link }), undefined, link);
  }
});

test('writing one setting holds only that one', async () => {
  const local: any = storage();
  const page: any = context(local);
  page.chrome.runtime = {};
  page.chrome.storage.local = {
    get: (key: any, done: any) => (done ? local.get(key).then(done) : local.get(key)),
    set: (items: any, done: any) => local.set(items).then(done), remove: local.remove
  };
  await page.PRR_SETTINGS.write({ editor: '' });
  assert.deepEqual(plain(local.held['prr.settings']), { editor: '' });
});

test('a draft started from older words does not replace what another tab saved', async () => {
  const { PRR_KEEP: keep } = fresh();
  await keep.saveDraft(at('PRRC_a', { text: 'first draft', was: '' }));
  for (const text of ['second draft', '']) {
    assert.deepEqual(plain(await keep.saveDraft(at('PRRC_a', { text, was: '' }))), { node_id: 'PRRC_a', saved: false, conflict: 'first draft' });
  }
  assert.equal((await keep.drafts(PR)).drafts.PRRC_a.text, 'first draft');
  assert.equal((await keep.saveDraft(at('PRRC_a', { text: 'next', was: 'first draft\n' }))).saved, true);
});

test('Addressed keeps the latest comment it saw, and only while it is Addressed', async () => {
  const { PRR_KEEP: keep } = fresh();
  assert.deepEqual(plain(await keep.save(at('PRRC_a', { status: 'addressed', seen_id: '12' }))), { node_id: 'PRRC_a', status: 'addressed', seen_id: '12' });
  assert.deepEqual(plain((await keep.shown(PR)).PRRC_a), { status: 'addressed', seen_id: '12' });
  await keep.save(at('PRRC_a', { status: 'addressed', seen_id: '15' }));
  assert.equal((await keep.shown(PR)).PRRC_a.seen_id, '15');
  await keep.save(at('PRRC_a', { status: null }));
  assert.equal((await keep.shown(PR)).PRRC_a, undefined);
  for (const fields of [{ seen_id: '12' }, { status: 'ready', seen_id: '12' }, { status: 'addressed', seen_id: 'PRRC_b' }, { status: 'addressed', seen_id: 12 }]) {
    await assert.rejects(async () => keep.save(at('PRRC_a', fields)), { state: 'bad-message' });
  }
});

test('a new reply is a later submitted comment from someone else', () => {
  const { PRR_MARKS: marks } = fresh();
  const thread = [{ id: 10 }, { id: '12', mine: true }, { id: 14, mine: true, pending: true }];
  assert.equal(marks.latest(thread), '12');
  assert.equal(marks.latest([{ id: 'PRRC_a' }]), null);
  const kept = { status: 'addressed', seen_id: '12' };
  assert.equal(marks.newReply(kept, thread), false);
  assert.equal(marks.newReply(kept, [...thread, { id: 16, mine: true }]), false, 'your own reply');
  assert.equal(marks.newReply(kept, [...thread, { id: 16 }]), true);
  assert.equal(marks.newReply(kept, [{ id: 10 }, { id: 16 }]), true, 'the comment it saw was deleted');
  assert.equal(marks.newReply({ status: 'addressed' }, [{ id: 16 }]), false, 'marked before numbers were kept');
  assert.equal(marks.newReply(undefined, [{ id: 16 }]), false);
});

test('the bar keeps files or comments, and Delete all data removes it', async () => {
  const page: any = fresh();
  assert.equal(await page.PRR_SETTINGS.track(), null);
  await page.PRR_SETTINGS.setTrack('comments');
  assert.equal(await page.PRR_SETTINGS.track(), 'comments');
  await page.PRR_KEEP.save(at('PRRC_a', { status: 'ready' }));
  await page.PRR_DATA.deleteAll();
  assert.equal(await page.PRR_SETTINGS.track(), null);
  assert.deepEqual(plain(page.chrome.storage.local.held), {});
});

test('a note saved from older words is refused', async () => {
  const keep = context(storage()).PRR_KEEP;
  const at = { owner: 'a', repo: 'b', pr: '1', node_id: 'PRRC_a' };
  await keep.save({ ...at, request: 'theirs' });
  const late = await keep.save({ ...at, request: 'mine', request_was: '' });
  assert.deepStrictEqual([late.conflict, late.request], ['theirs', 'theirs']);
});
