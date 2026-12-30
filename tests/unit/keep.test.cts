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

test('a new helper is sent what an older one already had', async () => {
  const store = storage();
  const page = context(store);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', '..', 'extension', 'lib', 'sync.js'), 'utf8'), page);
  await page.PRR_KEEP.save(at('PRRC_a', { status: 'ready' }));
  store.held['prr.sync.' + page.PRR_KEEP.keyOf(PR).slice(page.PRR_KEEP.PREFIX.length)] = { PRRC_a: { status: 'ready' } };   // the older helper's memory
  const pushed: any[] = [];
  await page.PRR_SYNC.run(PR, async (op: string, fields: any) => { if (op === 'sync.push') pushed.push(plain(fields.entries)); return { ok: true, entries: {} }; });
  assert.equal(pushed[0].PRRC_a.fields.status.v, 'ready');
});
