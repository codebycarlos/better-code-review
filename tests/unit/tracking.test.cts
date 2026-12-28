'use strict';
// Which comments are tracked and where each one stands (extension/lib/tracking.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

(globalThis as any).self = globalThis;
for (const file of ['marks.js', 'tracking.js']) require(path.join(__dirname, '..', '..', 'extension', 'lib', file));
const T = (globalThis as any).PRR_TRACKING;

let made = 0;
const row = (thread: string, author: string, over: any = {}) => {
  const id = ++made;
  return Object.assign({ id, node_id: 'N' + id, thread, author, mine: author === 'ada', pending: false, resolved: false, outdated: false }, over);
};
const pr = (author: string | null, comments: any[], marks: any = {}, over: any = {}) => Object.assign({ viewer: 'ada', author, state: 'open', comments, data: marks }, over);
const names = (tracked: any) => tracked.items.map((i: any) => i.row.node_id);
const state = (status: string | null, done = false, newReply = false) => ({ status, done, newReply });

test('your own pull request is one whose two names are known and the same', () => {
  assert.equal(T.isOwn({ viewer: 'ada', author: 'ada' }), true);
  assert.equal(T.isOwn({ viewer: 'ada', author: 'bob' }), false);
  for (const [viewer, author] of [['', ''], [null, null], ['', 'ada'], ['ada', '']]) assert.equal(T.isOwn({ viewer, author }), false);
});

test('GitHub\'s own answer comes before the names', () => {
  assert.deepEqual([T.isOwn({ viewer: 'ada', author: 'bob', own: true }), T.isOwn({ viewer: '', author: '', own: false })], [true, false]);
});

test('with no names known, no conversation is tracked', () => {
  const t = T.track(pr('', [row('a', 'bob')], {}, { viewer: '' }));
  assert.deepEqual([t.set, t.items.length, t.counts], [null, 0, { pending: 0, address: 0, look: 0 }]);
});

test('a pending comment is Needs work, Ready or not marked yet', () => {
  const a = row('a', 'ada', { pending: true }), b = row('b', 'ada', { pending: true }), c = row('c', 'ada', { pending: true });
  const data = pr('bob', [a, b, c], { [a.node_id]: { status: 'improve' }, [b.node_id]: { status: 'ready' } });
  assert.deepEqual([a, b, c].map((r) => T.stateOf(data, r)), [state('improve'), state('ready', true), state(null)]);
  const t = T.track(data);
  assert.deepEqual([t.set, t.done, t.counts.pending], ['pending', 1, 3]);
});

test('a pending reply does not take the status of the conversation it is in', () => {
  const a = row('a', 'bob'), mine = row('a', 'ada', { pending: true });
  const data = pr('ada', [a, mine], { [a.node_id]: { status: 'addressed' } });
  assert.deepEqual([T.stateOf(data, a), T.stateOf(data, mine)], [state('addressed', true), state(null)]);
});

test('a pending reply takes a status kept on the comment it answers, but not one left on your own submitted comment', () => {
  const a = row('a', 'bob'), mine = row('a', 'ada'), reply = row('a', 'ada', { pending: true });
  const of = (marks: any) => T.stateOf(pr('bob', [a, mine, reply], marks), reply);
  assert.deepEqual(of({ [a.node_id]: { status: 'improve' } }), state('improve'));
  for (const status of ['improve', 'ready']) assert.deepEqual(of({ [mine.node_id]: { status } }), state(null));
  assert.deepEqual(of({ [a.node_id]: { status: 'improve' }, [reply.node_id]: { status: 'ready' } }), state('ready', true));
});

test('a submitted comment is Open, Addressed or Resolved, and Ready from before it was submitted counts as Open', () => {
  const a = row('a', 'bob'), b = row('b', 'bob'), c = row('c', 'bob', { resolved: true }), d = row('d', 'ada');
  const data = pr('ada', [a, b, c, d], { [b.node_id]: { status: 'addressed' }, [c.node_id]: { status: 'addressed' }, [d.node_id]: { status: 'ready' } });
  assert.deepEqual([a, b, c, d].map((r) => T.stateOf(data, r)), [state('open'), state('addressed', true), state('resolved', true), state('open')]);
  const t = T.track(data);
  assert.deepEqual([t.set, t.items.length, t.done], ['address', 3, 2], 'your own note nobody answered is not counted');
  assert.equal(T.track(pr('ada', [row('e', 'ada', { ai: true })])).items.length, 1, 'your AI review comment is');
});

test('a conversation where your comment is last is Replied', () => {
  const a = row('a', 'bob'), reply = row('a', 'ada');
  assert.deepEqual(T.stateOf(pr('ada', [a, reply]), a), state('replied', true));
});

test('a later reply from someone else puts an Addressed comment back to address', () => {
  const a = row('a', 'bob'), marks = { [a.node_id]: { status: 'addressed', seen_id: String(a.id) } };
  const of = (...more: any[]) => T.stateOf(pr('ada', [a, ...more], marks), a);
  const later = row('a', 'bob');
  assert.deepEqual(of(), state('addressed', true));
  assert.deepEqual(of(later), state('open', false, true));
  assert.equal(of(row('a', 'ada')).newReply, false, 'your own reply');
  assert.equal(of(later, row('a', 'ada')).newReply, false, 'you answered it');
  assert.equal(of(later, row('a', 'ada', { pending: true })).newReply, true, 'nobody sees a pending answer');
});

test('a mark that does not say what was seen never claims a new reply', () => {
  const a = row('a', 'bob'), b = row('a', 'bob');
  assert.equal(T.stateOf(pr('ada', [a, b], { [a.node_id]: { status: 'addressed' } }), a).newReply, false);
});

test('the helper\'s row of a conversation knows about replies past the comments that were read', () => {
  const a = row('a', 'ada'), marks = { [a.node_id]: { status: 'addressed', seen_id: String(a.id) } };
  const of = (last_mine: boolean, last_other_id: number | null, marked: any) => pr('bob', [a], marked, { threads: [{ id: 'a', last_mine, last_other_id }] });
  assert.equal(T.stateOf(of(false, a.id + 500, marks), a).newReply, true);
  assert.equal(T.stateOf(of(true, a.id + 500, marks), a).newReply, false);
  assert.deepEqual([T.track(of(false, a.id + 500, {})).set, T.track(of(true, null, {})).set], ['look', null]);
});

test('your pull request tracks each conversation once, without general comments and reports', () => {
  const a = row('a', 'bob'), b = row('b', 'reviewer[bot]');
  const t = T.track(pr('ada', [a, row('a', 'ada'), row('', 'bob'), row('c', 'vercel[bot]'), b]));
  assert.deepEqual(names(t), [a.node_id, b.node_id]);
});

test('comments to address come before your pending ones until they are done, unless you chose', () => {
  const a = row('a', 'bob'), mine = row('b', 'ada', { pending: true });
  const data = pr('ada', [a, mine]);
  assert.equal(T.track(data).set, 'address');
  assert.equal(T.track(data, { prefer: 'pending' }).set, 'pending');
  assert.equal(T.track(data, { prefer: 'look' }).set, 'address', 'a set with nothing in it is not used');
  assert.equal(T.track(pr('ada', [Object.assign({}, a, { resolved: true }), mine])).set, 'pending');
});

test('on someone else\'s, only conversations you started that need a look are tracked', () => {
  const quiet = row('a', 'ada'), answered = row('b', 'ada'), moved = row('c', 'ada', { outdated: true }), theirs = row('d', 'cat');
  const closed = row('e', 'ada', { resolved: true }), marked = row('f', 'ada', { outdated: true }), back = row('g', 'ada'), done = row('h', 'ada', { outdated: true });
  const t = T.track(pr('bob', [quiet, answered, row('b', 'bob'), moved, theirs, row('d', 'bob'), closed, row('e', 'bob'), marked, back, row('g', 'bob'),
    done, row('h', 'bob', { outdated: true }), row('h', 'ada', { outdated: true })],
  { [marked.node_id]: { status: 'addressed', seen_id: String(marked.id) }, [back.node_id]: { status: 'addressed', seen_id: String(back.id) } }));
  assert.equal(t.set, 'look');
  assert.deepEqual(names(t), [answered.node_id, moved.node_id, back.node_id]);
  assert.deepEqual(t.items.map((i: any) => [i.status, i.newReply, i.outdated]), [['open', false, false], ['open', false, true], ['open', true, false]]);
});

test('every conversation of someone else\'s is tracked only when you choose it', () => {
  const data = pr('bob', [row('a', 'cat'), row('b', 'ada', { resolved: true })]);
  assert.deepEqual([T.track(data).set, T.track(data).counts.address], [null, 2]);
  const t = T.track(data, { prefer: 'address' });
  assert.deepEqual([t.set, t.items.length, t.done], ['address', 2, 1]);
});

test('your pending comments come first on someone else\'s', () => {
  const t = T.track(pr('bob', [row('a', 'ada'), row('a', 'bob'), row('b', 'ada', { pending: true })]));
  assert.deepEqual([t.set, t.counts], ['pending', { pending: 1, address: 1, look: 1 }]);
});

test('only pending comments are tracked from the page alone, on some commits, or once merged', () => {
  const comments = [row('a', 'bob'), row('b', 'ada', { pending: true })];
  for (const [over, options] of [[{ partial: true }, {}], [{ state: 'merged' }, {}], [{}, { wholeDiff: false }]]) {
    assert.deepEqual(T.track(pr('ada', comments, {}, over), options).counts, { pending: 1, address: 0, look: 0 });
  }
});

test('comments are in page order: by file, then down the file, whatever order they were written in', () => {
  const at = (id: number, path: string, line: number | null, over: any = {}) => row('T' + id, 'ada', { id, node_id: 'N' + id, pending: true, path, line, ...over });
  const hunk = '@@ -40,3 +18,3 @@\n context\n+added\n-removed';
  // written: line 20, another file, then line 19 above the first; 6 is on a removed line that stands between new lines 19 and 20
  const list = [at(1, 'b.ts', 20), at(2, 'a.ts', 5), at(3, 'b.ts', 19), at(4, 'b.ts', null), at(5, 'gone.ts', 1), at(6, 'b.ts', 41, { old: true, hunk })];
  assert.deepEqual(names(T.track(pr('bob', list), { files: ['b.ts', 'a.ts'] })), ['N4', 'N3', 'N6', 'N1', 'N2', 'N5']);
  assert.deepEqual(names(T.track(pr('bob', list))), ['N2', 'N4', 'N3', 'N6', 'N1', 'N5'], 'by name while the files are not known');
  assert.deepEqual(names(T.track(pr('bob', [list[2], list[0], list[1]], {}, { partial: true }))), ['N3', 'N1', 'N2'], 'the page alone is in order already');
});

test('your own follow-up takes a conversation whose code changed off the list', () => {
  const first = row('T1', 'ada', { outdated: true }), again = row('T1', 'ada', { outdated: true }), alone = row('T3', 'ada', { outdated: true });
  const data = pr('bob', [first, again, alone]);
  assert.deepEqual(names(T.track(data)), [alone.node_id]);
  const unsent = row('T3', 'ada', { outdated: true, pending: true });
  assert.ok(names(T.track(pr('bob', [first, again, alone, unsent]), { prefer: 'look' })).includes(alone.node_id), 'a reply not sent yet does not');
});
