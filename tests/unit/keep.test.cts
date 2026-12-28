// Storage, two tabs writing at once, the size limit, export and import, and the editor link.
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
  ['settings.js', 'marks.js', 'keep.js', 'backup.js', 'editor-link.js'].forEach((file) => vm.runInContext(fs.readFileSync(path.join(__dirname, '..', '..', 'extension', 'lib', file), 'utf8'), page));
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

test('a status, a note and a draft are kept and read back, whatever the case of the repository', async () => {
  const { PRR_KEEP: keep } = fresh();
  assert.deepEqual(plain(await keep.save(at('PRRC_a', { status: 'ready', note: 'mine' }))), { node_id: 'PRRC_a', status: 'ready', note: 'mine' });
  await keep.saveDraft(at('PRRC_a', { text: ' Done.\r\n<!-- ai-pr-review x --> ' }));
  const lower = { owner: 'acme', repo: 'widgets', pr: '7' };
  assert.deepEqual(plain(await keep.shown(lower)), { PRRC_a: { status: 'ready', note: 'mine' } });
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
  await keep.save(at('11', { status: 'ready', note: 'old' }));
  await keep.saveDraft(at('11', { text: 'draft' }));
  await keep.save(at('22', { note: 'number' }));
  await keep.save(at('PRRC_b', { note: 'id' }));
  await keep.adopt(PR, [{ id: 11, node_id: 'PRRC_a' }, { id: 22, node_id: 'PRRC_b' }]);
  const shown = plain(await keep.shown(PR));
  assert.deepEqual(Object.keys(shown).sort(), ['PRRC_a', 'PRRC_b']);
  assert.deepEqual(shown.PRRC_a, { status: 'ready', note: 'old' });
  assert.ok(shown.PRRC_b.note.includes('id') && shown.PRRC_b.note.includes('number'));
  assert.equal((await keep.drafts(PR)).drafts.PRRC_a.text, 'draft');
});

test('an older export does not bring back what was removed since', async () => {
  const page: any = fresh();
  await page.PRR_KEEP.save(at('PRRC_a', { note: 'gone soon' }));
  const file = JSON.stringify(await page.PRR_BACKUP.exportData());
  await page.PRR_KEEP.save(at('PRRC_a', { note: '' }));
  await page.PRR_BACKUP.importData(file);
  assert.deepEqual(plain(await page.PRR_KEEP.shown(PR)), {});
});

test('what is not usable is refused', async () => {
  const { PRR_KEEP: keep } = fresh();
  for (const fields of [at('PRRC_a', { status: 'done' }), at('PRRC_a', { note: 'x'.repeat(4001) }), at('PRRC_a', {}), at('__proto__', { note: 'x' }),
    at('a b', { note: 'x' }), { owner: '..', repo: '..', pr: 1, node_id: 'a', note: 'x' }]) {
    await assert.rejects(async () => keep.save(fields), { state: 'bad-message' });
  }
});

test('two tabs writing at once keep both writes', async () => {
  const local = storage(), navigator = sharedLocks();
  const one = (context(local, navigator) as any).PRR_KEEP, two = (context(local, navigator) as any).PRR_KEEP;
  await Promise.all([one.save(at('PRRC_a', { status: 'ready' })), two.save(at('PRRC_b', { note: 'b' })), two.save(at('PRRC_a', { note: 'a' })), one.saveDraft(at('PRRC_b', { text: 'd' }))]);
  assert.deepEqual(plain(await one.shown(PR)), { PRRC_a: { status: 'ready', note: 'a' }, PRRC_b: { note: 'b' } });
  assert.equal((await two.drafts(PR)).drafts.PRRC_b.text, 'd');
});

test('a full store refuses to grow with a plain message, and still lets you remove', async () => {
  const page: any = fresh();
  await page.PRR_KEEP.save(at('PRRC_a', { note: 'kept' }));
  page.chrome.storage.local.held.filler = 'x'.repeat(page.PRR_KEEP.LIMIT);
  await assert.rejects(page.PRR_KEEP.save(at('PRRC_b', { note: 'more' })), { state: 'storage-full', message: /Export your data in Preferences/ });
  await page.PRR_KEEP.save(at('PRRC_a', { note: '' }));
  assert.deepEqual(plain(await page.PRR_KEEP.shown(PR)), {});
});

test('an export imported elsewhere gives the same data', async () => {
  const from: any = fresh(), to: any = fresh();
  await from.PRR_KEEP.save(at('PRRC_a', { status: 'ready', note: 'mine' }));
  await from.PRR_KEEP.saveDraft(at('PRRC_a', { text: 'draft' }));
  from.chrome.storage.local.held['prr.settings'] = { editor: 'zed', folders: { 'acme/widgets': '/src/widgets' } };
  const file = JSON.stringify(await from.PRR_BACKUP.exportData());
  assert.deepEqual(plain(await to.PRR_BACKUP.importData(file)), { comments: 1, preferences: 2, kept: 0 });
  assert.deepEqual(plain(to.chrome.storage.local.held), plain(from.chrome.storage.local.held));
  assert.deepEqual(plain(await to.PRR_BACKUP.importData(file)), { comments: 0, preferences: 0, kept: 0 });
});

test('import adds: the newer status and draft win, both notes are kept, and settings set here stay', async () => {
  const page: any = fresh();
  const entry = (more: any) => Object.assign({ updated_at: '2026-01-02T00:00:00Z' }, more);
  page.chrome.storage.local.held['prr.comments.acme/widgets#7'] = { schema: 1, comments: { PRRC_a: entry({ status: 'ready', note: 'here', draft: { text: 'old', at: '2026-01-01T00:00:00Z' } }) } };
  page.chrome.storage.local.held['prr.settings'] = { editor: 'zed' };
  await page.PRR_BACKUP.importData(JSON.stringify({ better_code_review: 1, settings: { editor: 'vscode', link: 'x' },
    comments: { 'acme/widgets#7': { PRRC_a: entry({ status: 'improve', note: 'there', updated_at: '2026-01-01T00:00:00Z', draft: { text: 'new', at: '2026-01-03T00:00:00Z' } }) } } }));
  const got = plain((await page.PRR_KEEP.shown(PR)).PRRC_a);
  assert.deepEqual(got, { status: 'ready', note: 'here\n\nthere' });
  assert.equal((await page.PRR_KEEP.drafts(PR)).drafts.PRRC_a.text, 'new');
  assert.equal(page.chrome.storage.local.held['prr.settings'].editor, 'zed');
});

test('a file that is not an export is refused and changes nothing', () => {
  const page: any = fresh();
  for (const text of ['nope', '[]', '{"better_code_review":2,"comments":{}}']) assert.throws(() => page.PRR_BACKUP.importData(text), /not a Better Code Review export/);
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

test('an import leaves out settings of the wrong kind, and keeps the ones set here', async () => {
  const held = { 'prr.settings': { editor: 'zed', folders: { 'a/b': '/here' } } };
  const page: any = context(storage(held), sharedLocks());
  await page.PRR_BACKUP.importData(JSON.stringify({ better_code_review: 1, comments: {},
    settings: { editor: 'vscode', prompt: 7, ask: 'no', check_ai: false, surprise: 'x', folders: { 'a/b': '/there', 'c/d': '/new', 'bad': '/x', 'e/f': 5 } } }));
  assert.deepEqual(plain(held['prr.settings']), { editor: 'zed', check_ai: false, folders: { 'a/b': '/here', 'c/d': '/new' } });
});

test('an import leaves cleared things cleared and an older status does not win', async () => {
  const { PRR_KEEP: keep, PRR_BACKUP: backup } = fresh();
  await keep.save(at('PRRC_a', { status: 'ready', suggestion: 'job1', note: 'n' }));
  const file = await backup.exportData();
  await new Promise((r) => setTimeout(r, 5));
  await keep.save(at('PRRC_a', { status: 'addressed', suggestion: null }));
  await backup.importData(typeof file === 'string' ? file : JSON.stringify(file));
  const now = (await keep.shown(PR)).PRRC_a;
  assert.equal(now.status, 'addressed');
  assert.equal(now.suggestion, undefined);
});

test('writing one setting holds only that one, and an import may replace a default', async () => {
  const local: any = storage();
  const page: any = context(local);
  page.chrome.runtime = {};
  page.chrome.storage.local = {
    get: (key: any, done: any) => (done ? local.get(key).then(done) : local.get(key)),
    set: (items: any, done: any) => local.set(items).then(done), remove: local.remove
  };
  await page.PRR_SETTINGS.write({ editor: '' });
  assert.deepEqual(plain(local.held['prr.settings']), { editor: '' });
  const file = JSON.parse(JSON.stringify(await page.PRR_BACKUP.exportData()));
  const text = typeof file === 'string' ? JSON.parse(file) : file;
  text.settings = { editor: 'vscode', improve: true };
  assert.deepEqual(plain(await page.PRR_BACKUP.importData(JSON.stringify(text))), { comments: 0, preferences: 1, kept: 0 });
  assert.equal(local.held['prr.settings'].editor, 'vscode');
});

test('a note edit does not let an older status in a file replace a newer one here', async () => {
  const wait = () => new Promise((r) => setTimeout(r, 5));
  const { PRR_KEEP: keep, PRR_BACKUP: backup } = fresh();
  await keep.save(at('PRRC_a', { status: 'improve' }));
  const other = await backup.exportData();
  await wait();
  await keep.save(at('PRRC_a', { status: 'addressed' }));
  const newer = await backup.exportData();
  await keep.save(at('PRRC_a', { status: 'improve' }));
  await wait();
  other.comments = JSON.parse(JSON.stringify(newer.comments));
  const entry = (Object as any).values(other.comments)[0].PRRC_a;
  Object.assign(entry, { status: 'ready', status_at: '2000-01-01T00:00:00.000Z', updated_at: '2999-01-01T00:00:00.000Z', note: 'edited later' });
  await backup.importData(JSON.stringify(other));
  const held = (await keep.shown(PR)).PRRC_a;
  assert.equal(held.status, 'improve');
  assert.equal(held.note, 'edited later');
});

test('a note or a draft started from older words does not replace what another tab saved', async () => {
  const { PRR_KEEP: keep } = fresh();
  await keep.save(at('PRRC_a', { note: 'first tab', was: '' }));
  assert.deepEqual(plain(await keep.save(at('PRRC_a', { note: 'second tab', was: '' }))), { node_id: 'PRRC_a', status: null, note: 'first tab', conflict: true });
  assert.equal((await keep.shown(PR)).PRRC_a.note, 'first tab');
  await keep.save(at('PRRC_a', { note: 'both', was: 'first tab' }));
  assert.equal((await keep.shown(PR)).PRRC_a.note, 'both');

  await keep.saveDraft(at('PRRC_a', { text: 'first draft', was: '' }));
  for (const text of ['second draft', '']) {
    assert.deepEqual(plain(await keep.saveDraft(at('PRRC_a', { text, was: '' }))), { node_id: 'PRRC_a', saved: false, conflict: 'first draft' });
  }
  assert.equal((await keep.drafts(PR)).drafts.PRRC_a.text, 'first draft');
  assert.equal((await keep.saveDraft(at('PRRC_a', { text: 'next', was: 'first draft\n' }))).saved, true);
});

test('Addressed keeps the latest comment it saw, and only while it is Addressed', async () => {
  const { PRR_KEEP: keep } = fresh();
  assert.deepEqual(plain(await keep.save(at('PRRC_a', { status: 'addressed', seen_id: '12' }))), { node_id: 'PRRC_a', status: 'addressed', note: '', seen_id: '12' });
  await keep.save(at('PRRC_a', { note: 'mine' }));
  assert.deepEqual(plain((await keep.shown(PR)).PRRC_a), { status: 'addressed', seen_id: '12', note: 'mine' });
  await keep.save(at('PRRC_a', { status: 'addressed', seen_id: '15' }));
  assert.equal((await keep.shown(PR)).PRRC_a.seen_id, '15');
  await keep.save(at('PRRC_a', { status: null }));
  assert.deepEqual(plain((await keep.shown(PR)).PRRC_a), { note: 'mine' });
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

test('an import takes the latest comment seen from the same side as the status', async () => {
  const node = (page: any) => page.chrome.storage.local.held['prr.comments.acme/widgets#7'].comments.PRRC_a;
  const entry = (time: string, more: any) => Object.assign({ status: 'addressed', status_at: time, updated_at: time }, more);
  const OLD = '2026-01-01T00:00:00Z', NEW = '2026-01-02T00:00:00Z';
  const cases = [
    { here: entry(OLD, { seen_id: '12' }), there: entry(NEW, { seen_id: '15' }), status: 'addressed', seen_id: '15' },
    { here: entry(NEW, { seen_id: '15' }), there: entry(OLD, { seen_id: '12' }), status: 'addressed', seen_id: '15' },
    { here: entry(NEW, {}), there: entry(OLD, { seen_id: '12' }), status: 'addressed', seen_id: undefined },
    { here: entry(OLD, { seen_id: '12' }), there: entry(NEW, { status: 'ready' }), status: 'ready', seen_id: undefined },
    { here: { note: 'mine', updated_at: OLD }, there: entry(NEW, { seen_id: '12' }), status: 'addressed', seen_id: '12' },
    { here: entry(OLD, { seen_id: '12' }), there: { note: 'mine', updated_at: NEW }, status: 'addressed', seen_id: '12' }
  ];
  for (const { here, there, status, seen_id } of cases) {
    const page: any = fresh();
    page.chrome.storage.local.held['prr.comments.acme/widgets#7'] = { schema: 1, comments: { PRRC_a: here } };
    await page.PRR_BACKUP.importData(JSON.stringify({ better_code_review: 1, settings: {}, comments: { 'acme/widgets#7': { PRRC_a: there } } }));
    assert.deepEqual([node(page).status, node(page).seen_id], [status, seen_id]);
  }
});

test('the bar keeps what it tracks; it is exported, imported when not chosen here, and deleted', async () => {
  const from: any = fresh(), to: any = fresh();
  assert.equal(await from.PRR_SETTINGS.track(), null);
  await from.PRR_SETTINGS.setTrack('comments');
  assert.equal(await from.PRR_SETTINGS.track(), 'comments');
  await from.PRR_KEEP.save(at('PRRC_a', { status: 'addressed', seen_id: '12' }));
  const file = JSON.stringify(await from.PRR_BACKUP.exportData());
  assert.deepEqual(plain(await to.PRR_BACKUP.importData(file)), { comments: 1, preferences: 1, kept: 0 });
  assert.equal(await to.PRR_SETTINGS.track(), 'comments');
  assert.deepEqual(plain(await to.PRR_KEEP.shown(PR)), { PRRC_a: { status: 'addressed', seen_id: '12' } });
  await to.PRR_SETTINGS.setTrack('files');
  assert.deepEqual(plain(await to.PRR_BACKUP.importData(file)), { comments: 0, preferences: 0, kept: 1 });
  assert.equal(await to.PRR_SETTINGS.track(), 'files');
  await to.PRR_BACKUP.importData(JSON.stringify({ better_code_review: 1, settings: {}, track: 'other', comments: {} }));
  assert.equal(await to.PRR_SETTINGS.track(), 'files');
  await to.PRR_BACKUP.deleteAll();
  assert.equal(await to.PRR_SETTINGS.track(), null);
  assert.deepEqual(plain(to.chrome.storage.local.held), {});
});
