// lib/sync.ts: what changed here is pushed, the agent's changes are pulled, and words typed meanwhile stay.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function context() {
  const held: any = {};
  const copy = (value: any) => JSON.parse(JSON.stringify(value));
  const local = {
    async get(key: any) { if (key === null) return copy(held); return copy(Object.fromEntries([].concat(key).filter((k) => k in held).map((k) => [k, held[k]]))); },
    async set(items: any) { Object.assign(held, copy(items)); },
    async remove(key: any) { delete held[key]; }
  };
  const page: any = { chrome: { storage: { local } }, TextEncoder };
  page.self = page;
  vm.createContext(page);
  ['keep.js', 'sync.js'].forEach((file) => vm.runInContext(fs.readFileSync(path.join(__dirname, '..', '..', 'extension', 'lib', file), 'utf8'), page));
  return page;
}
const PR = { owner: 'acme', repo: 'widgets', pr: 7 };

test('changes go both ways and only what changed is pushed', async () => {
  const { PRR_KEEP: keep, PRR_SYNC: sync } = context();
  await keep.save({ ...PR, node_id: 'PRRC_a', note: 'mine' });
  const pushed: any[] = [];
  let entries: any = {};
  const send = async (op: string, fields: any) => { if (op === 'sync.push') pushed.push(JSON.parse(JSON.stringify(fields.entries))); return { ok: true, entries }; };
  await sync.run(PR, send);
  assert.deepEqual(Object.keys(pushed[0].PRRC_a.fields), ['note']);
  entries = { PRRC_a: { fields: { note: { v: 'mine', by: 'you' }, status: { v: 'ready', by: 'agent' } } } };
  const done = await sync.run(PR, send);
  assert.deepEqual([...done.agent], ['PRRC_a status']);
  assert.equal((await keep.shown(PR)).PRRC_a.status, 'ready');
  await sync.run(PR, send);
  assert.equal(pushed.length, 1);
});

test('a note typed during a sync is not written over', async () => {
  const { PRR_KEEP: keep, PRR_SYNC: sync } = context();
  const send = async (op: string) => {
    if (op === 'sync.pull') await keep.save({ ...PR, node_id: 'PRRC_a', note: 'typing' });
    return { ok: true, entries: { PRRC_a: { fields: { note: { v: 'agent words', by: 'agent' } } } } };
  };
  await sync.run(PR, send);
  assert.equal((await keep.shown(PR)).PRRC_a.note, 'typing');
});
