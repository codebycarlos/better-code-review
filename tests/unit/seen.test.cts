'use strict';
// The side panel's records (extension/lib/seen.js): what may raise, lower or clear a count, whose they are and how many are kept.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const LIB = path.join(__dirname, '..', '..', 'extension', 'lib');

function world() {
  const data = {};
  const copy = (v: any) => JSON.parse(JSON.stringify(v));
  const local = {
    get: async (keys: any) => copy(keys === null ? data : Object.fromEntries([].concat(keys).filter((k) => k in data).map((k) => [k, data[k]]))),
    set: async (items: any) => { Object.assign(data, copy(items)); },
    remove: async (keys: any) => { [].concat(keys).forEach((k) => delete data[k]); }
  };
  const self: any = {};
  const context = vm.createContext({ self, chrome: { storage: { local } }, TextEncoder });
  ['keep.js', 'seen.js', 'backup.js'].forEach((f) => vm.runInContext(fs.readFileSync(path.join(LIB, f), 'utf8'), context));
  const seen = self.PRR_SEEN;
  const page = (over: any) => Object.assign({ login: 'ada', owner: 'Acme', repo: 'parcels', pr: '7', title: 'Fix labels', total: null, drawn: [], closed: false, visit: false }, over);
  const read = (over: any) => seen.update(page(over));
  const cards = () => JSON.parse(JSON.stringify(seen.list(copy(data))));
  const note = (node: any, over: any) => self.PRR_KEEP.save(Object.assign({ owner: 'Acme', repo: 'parcels', pr: '7', node_id: node }, over));
  return { data, self, seen, read, cards, note };
}
const one = (w: any) => { const all = w.cards(); assert.equal(all.length, 1); return all[0]; };

test('a full count makes a card with its marks', async () => {
  const w = world();
  await w.note('1', { status: 'improve' });
  await w.note('2', { status: 'ready' });
  await w.read({ total: 3, drawn: ['1', '2', '3'], visit: true });
  const c = one(w);
  assert.deepEqual([c.owner, c.repo, c.pr, c.title, c.pending, c.improve, c.ready], ['Acme', 'parcels', '7', 'Fix labels', 3, 1, 1]);
});

test('a page that does not say the total never clears or lowers it', async () => {
  const w = world();
  await w.read({ total: 3, visit: true });
  await w.read({ drawn: [] });
  await w.read({ drawn: ['1'], visit: true });
  assert.equal(one(w).pending, 3);
});

test('comments drawn on the page can raise it', async () => {
  const w = world();
  await w.read({ drawn: ['1'], visit: true });
  await w.read({ drawn: ['1', '2'] });
  assert.equal(one(w).pending, 2);
});

test('only a full reading lowers or removes', async () => {
  const w = world();
  await w.read({ total: 3, visit: true });
  await w.read({ total: 1 });
  assert.equal(one(w).pending, 1);
  await w.read({ total: 0 });
  assert.deepEqual(w.cards(), []);
  assert.equal(Object.keys(w.data).some((k) => k.startsWith('prr.seen.')), false);
});

test('a note or an unsent reply keeps the card, and a closed pull request with nothing pending drops it', async () => {
  const w: any = world();
  await w.note('1', { note: 'ask about this' });
  await w.self.PRR_KEEP.saveDraft({ owner: 'Acme', repo: 'parcels', pr: '7', node_id: '2', text: 'half a reply' });
  await w.read({ total: 0, visit: true });
  assert.deepEqual([one(w).notes, one(w).drafts], [1, 1]);
  await w.read({ total: 0, closed: true });
  assert.deepEqual(w.cards(), []);
});

test('a closed pull request with pending comments stays', async () => {
  const w = world();
  await w.read({ total: 2, closed: true, visit: true });
  assert.equal(one(w).pending, 2);
});

test('records belong to the login that made them', async () => {
  const w = world();
  await w.read({ total: 2, visit: true });
  await w.read({ login: 'grace', pr: '8', total: 1, visit: true });
  assert.equal(one(w).pr, '8');
  await w.read({ login: 'grace', total: 0, visit: true });
  await w.read({ login: 'ada', pr: '9', total: 0, visit: true });
  assert.deepEqual([one(w).pr, one(w).pending], ['7', 2]);
});

test('a note from before there were records shows without a title', async () => {
  const w = world();
  await w.note('1', { note: 'old' });
  const c = one(w);
  assert.deepEqual([c.owner, c.repo, c.pr, c.title, c.notes], ['acme', 'parcels', '7', '', 1]);
});

test('removed by hand: the note stays, and the card comes back on a visit or with more to do', async () => {
  const w: any = world();
  await w.note('1', { note: 'keep me' });
  await w.read({ total: 1, visit: true });
  await w.seen.remove(one(w));
  await w.read({ total: 1 });
  assert.deepEqual(w.cards(), []);
  assert.equal(w.data['prr.comments.acme/parcels#7'].comments['1'].note, 'keep me');
  await w.read({ total: 2 });
  assert.equal(one(w).pending, 2);
  await w.seen.remove(one(w));
  await w.read({ visit: true });
  assert.equal(one(w).pending, 2);
});

test('two tabs at once: both pull requests are kept', async () => {
  const w = world();
  await Promise.all([w.read({ total: 1, visit: true }), w.read({ pr: '8', total: 2, visit: true })]);
  assert.equal(w.cards().length, 2);
});

test('at most 200 records, and the oldest with a note is not the one dropped', async () => {
  const w: any = world();
  await w.note('1', { note: 'kept' });
  for (let pr = 7; pr < 7 + w.seen.CAP + 2; pr += 1) {
    await w.read({ pr: String(pr), total: 1, visit: true });
    w.data['prr.seen.ada acme/parcels#' + pr].seen = pr;
  }
  const left = Object.keys(w.data).filter((k) => k.startsWith('prr.seen.'));
  assert.equal(left.length, w.seen.CAP);
  assert.ok(left.includes('prr.seen.ada acme/parcels#7'));
  assert.ok(!left.includes('prr.seen.ada acme/parcels#8'));
});

test('a backup leaves the records out', async () => {
  const w: any = world();
  await w.note('1', { note: 'n' });
  await w.read({ total: 1, visit: true });
  w.self.PRR_SETTINGS = { read: async () => ({}) };
  const out = JSON.stringify(await w.self.PRR_BACKUP.exportData());
  assert.ok(out.includes('acme/parcels#7'));
  assert.ok(!out.includes('prr.seen.'));
});

test('every reading answers with the count kept, for Finish your review', async () => {
  const w = world();
  assert.deepEqual(JSON.parse(JSON.stringify(await w.read({ total: 3, visit: true }))), { pending: 3 });
  assert.equal((await w.read({ total: 3 })).pending, 3, 'nothing changed');
  assert.equal((await w.read({ total: 0 })).pending, 0, 'removed');
});

test('the list holds your pull requests with comments not submitted', async () => {
  const w = world();
  const waiting = () => w.seen.list(JSON.parse(JSON.stringify(w.data))).filter((card: any) => card.pending > 0).length;
  await w.read({ total: 2, visit: true });
  await w.read({ pr: '8', total: 1, visit: true });
  await w.note('1', { note: 'notes alone' });
  await w.read({ pr: '9', total: 0, visit: true });
  assert.equal(waiting(), 2);
  await w.seen.remove(w.cards().find((c: any) => c.pr === '8'));
  assert.equal(waiting(), 1);
  await w.read({ login: 'grace', pr: '10', total: 0, visit: true });
  assert.equal(waiting(), 0, 'another account');
});

test('a full reading keeps no more ids than there are comments, so a deleted one drops out', async () => {
  const w: any = world();
  await w.read({ total: 2, drawn: ['1', '2'], visit: true });
  await w.read({ total: 1, drawn: [] });
  assert.equal(w.data['prr.seen.ada acme/parcels#7'].ids.length, 1);
});

test('importing a backup does not bring back a note deleted here', async () => {
  const w: any = world();
  w.self.PRR_SETTINGS = { read: async () => ({}), DEFAULTS: { prompt: 'usual' } };
  await w.note('1', { status: 'ready', note: 'gone soon' });
  const file = await w.self.PRR_BACKUP.exportData();
  await new Promise((done) => setTimeout(done, 5));
  await w.note('1', { note: '' });
  await w.self.PRR_BACKUP.importData(JSON.stringify(file));
  assert.ok(!w.data['prr.comments.acme/parcels#7'].comments['1'].note);
});

test('an AI review prompt in a backup is offered first, and can be left out', async () => {
  const w: any = world();
  w.self.PRR_SETTINGS = { read: async () => ({}), DEFAULTS: {} };
  w.self.PRR_PROMPTS = { defaults: {}, error: () => '' };
  const file = JSON.stringify({ better_code_review: (await w.self.PRR_BACKUP.exportData()).better_code_review, comments: {}, settings: { prompts: { review: 'theirs' } } });
  assert.deepEqual({ ...(await w.self.PRR_BACKUP.newPrompts(file)) }, { review: 'theirs' });
  await w.self.PRR_BACKUP.importData(file, true);
  assert.equal((w.data['prr.settings'] || {}).prompts, undefined);
});

test('an AI review has a card while it runs, and after it ends until the pull request is opened', async () => {
  const w: any = world();
  await w.read({ visit: true, total: 0 });
  const where = { owner: 'Acme', repo: 'parcels', pr: '7' };
  await w.seen.review(where, { id: 'r1', state: 'running', findings: 0 }, true);
  await w.read({ visit: true, total: 0 });
  assert.deepEqual(one(w).ai, { id: 'r1', state: 'running', findings: 0, unseen: false });
  await w.seen.review(where, { id: 'r1', state: 'done', findings: 2 }, false);
  assert.deepEqual(one(w).ai, { id: 'r1', state: 'done', findings: 2, unseen: true });
  await w.read({ visit: true, total: 0 });
  assert.deepEqual(w.cards(), []);
});

test('an AI review read for the first time once it has ended makes no card', async () => {
  const w: any = world();
  await w.read({ visit: true, total: 0 });
  await w.seen.review({ owner: 'Acme', repo: 'parcels', pr: '7' }, { id: 'r1', state: 'done', findings: 2 }, false);
  assert.deepEqual(w.cards(), []);
});
