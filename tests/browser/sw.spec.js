'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..', '..', 'extension');
const plain = (value) => JSON.parse(JSON.stringify(value));

const HEAD = 'a'.repeat(40);
const ID = 'abcdefghijklmnopabcdefghijklmnop';

function worker(host, stored) {
  const asked = [];
  const listeners = [];
  const event = () => ({ addListener() {} });
  const chrome = {
    runtime: {
      id: ID, lastError: undefined, onInstalled: event(), onStartup: event(),
      onMessage: { addListener: (fn) => listeners.push(fn) },
      sendNativeMessage(name, msg, done) {
        asked.push(msg);
        const reply = host(msg);
        setImmediate(() => done(reply ? Object.assign({ v: 2, ok: true }, reply) : { v: 2, ok: false, state: 'bad-op', detail: String(msg.op) }));
      },
    },
    storage: { local: { get: (key, done) => done(key === 'prr.consent' ? { 'prr.consent': { version: 1 } } : stored ? { 'prr.settings': stored } : {}), set() {} }, onChanged: event() },
  };
  const context = { chrome, console, setTimeout };
  context.self = context;
  context.importScripts = (...files) => files.forEach((f) => vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), context, { filename: f }));
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8'), context, { filename: 'sw.js' });
  assert.equal(listeners.length, 1);
  const send = (msg, fromPage) => new Promise((resolve) => {
    const sender = { id: ID, url: fromPage ? 'https://github.com/acme/widgets/pull/42' : 'chrome-extension://' + ID + '/panel/panel.html' };
    listeners[0](Object.assign({ v: 2 }, msg), sender, resolve);
  });
  // a connected AI that does reviews, in place of the one the worker would look for
  const connect = () => {
    const begun = [];
    context.PRR_PROVIDER = Object.assign({}, context.PRR_PROVIDER, {
      hello: async () => ({ state: 'ready', jobs: ['review', 'reviews', 'stop'] }),
      begin: async (job, input) => { begun.push([job, input]); return { ok: true, output: { id: 'r1', reviews: [], unread: [] } }; }
    });
    return begun;
  };
  return { send, asked, connect };
}

const row = (id, extra) => Object.assign({ id, owner: 'acme', repo: 'widgets', pr: '42', head_sha: HEAD, created_at: '2026-12-20T01:00:00Z', findings: 1, parts: [], restored: false }, extra);
const finding = (id) => ({ id, path: 'src/a.ts', line: 3, headline: 'H ' + id });
const LOAD = { type: 'review.load', owner: 'acme', repo: 'widgets', pr: '42', head: HEAD };

function helper(over) {
  return (msg) => {
    const made = over && over(msg);
    if (made) return made;
    if (msg.op === 'list_reviews') {
      return { pick: 'full', pick_matches_head: true,
               reviews: [row('restored', { created_at: '2026-12-20T02:00:00Z', restored: true }), row('full', { parts: ['walkthrough', 'story', 'coverage'] })] };
    }
    if (msg.op === 'get_review') {
      return { review: { id: msg.review_id, key: 'k', head_sha: HEAD, base_sha: '', title: 'T', created_at: '', summary: '', parts: [], restored: false },
               verdict: { decision: 'Comment', counts: {} }, findings: [finding('f1')], next: null, total: 2, left_out: 1, coverage: [{ path: 'src/a.ts', read: true, reason_not_read: '' }] };
    }
    if (msg.op === 'pending_comments') return { key: 'k', comments: [{ finding: 'f1', comment_id: 7, comment_node_id: 'PRRC_x' }], unavailable: '' };
    return null;
  };
}

test('review.load sends the head, loads the review the helper picked and names it', async () => {
  const sw = worker(helper());
  const reply = await sw.send(LOAD, true);
  assert.equal(reply.ok, true);
  assert.equal(reply.review_id, 'full');
  assert.equal(reply.review.id, 'full');
  assert.deepEqual([reply.left_out, reply.stale, reply.pending_unavailable], [1, false, '']);
  assert.deepEqual(plain(reply.findings.map((f) => [f.id, f.comment_id])), [['f1', 7]]);
  assert.equal('decisions' in reply, false);
  const list = sw.asked.find((m) => m.op === 'list_reviews');
  assert.deepEqual([list.head, list.caller, list.v], [HEAD, 'github', 2]);
  assert.deepEqual(sw.asked.filter((m) => m.op === 'get_review').map((m) => m.review_id), ['full']);
});

test('the service worker has no rule of its own: a row the helper did not pick is never loaded', async () => {
  const empty = worker(helper((msg) => msg.op === 'list_reviews' ? { pick: '', reviews: [] } : null));
  const none = await empty.send(LOAD, true);
  assert.deepEqual([none.ok, none.state, none.detail], [false, 'no-review', 'acme/widgets#42']);
  const broken = { 'no pick': { pick: '', reviews: [row('restored')] }, 'a pick that is not listed': { pick: 'gone', reviews: [row('restored')] },
                   'no pick field': { reviews: [row('restored')] }, 'a list that is not a list': { pick: 'x', reviews: 'no' } };
  for (const [name, list] of Object.entries(broken)) {
    const sw = worker(helper((msg) => msg.op === 'list_reviews' ? list : null));
    assert.equal((await sw.send(LOAD, true)).state, 'host-error', name);
    assert.equal(sw.asked.some((m) => m.op === 'get_review'), false, name);
  }
});

test('a review picked for another commit is marked stale', async () => {
  const other = 'b'.repeat(40);
  const sw = worker(helper((msg) => msg.op === 'list_reviews' ? { pick: 'old', pick_matches_head: false, reviews: [row('old', { head_sha: other })] } : null));
  const reply = await sw.send(LOAD, true);
  assert.deepEqual([reply.review_id, reply.stale], ['old', true]);
});

test('a page of GitHub is refused the removed requests', async () => {
  const sw = worker(helper());
  for (const op of ['since', 'delete_kind', 'decisions']) {
    assert.equal((await sw.send({ type: 'row.op', op, fields: {} }, true)).state, 'bad-op', op);
  }
  assert.deepEqual(sw.asked, []);
});

test('an old tab that asks to add or delete comments gets bad-op, and the helper is never asked', async () => {
  const sw = worker(helper());
  for (const op of ['add_comments', 'delete_stale_comments']) {
    assert.equal((await sw.send({ type: 'row.op', op, fields: {} }, true)).state, 'bad-op', op);
  }
  assert.deepEqual(sw.asked, []);
});

test('a load from the page reads the pending comments without the helper\'s cache', async () => {
  const sw = worker(helper());
  await sw.send(Object.assign({}, LOAD, { fresh: true }), true);
  assert.equal(sw.asked.find((m) => m.op === 'pending_comments').fresh, true);
});

test('a message in the older contract gets no answer', () => {
  const sw = worker(helper());
  let answered = false;
  sw.send(Object.assign({}, LOAD, { v: 1 }), true).then(() => { answered = true; });
  return new Promise((resolve) => setImmediate(() => setImmediate(() => { assert.equal(answered, false); assert.deepEqual(sw.asked, []); resolve(); })));
});

test('a helper that answers in another contract is named as a mismatch', async () => {
  const sw = worker(() => ({ v: 3 }));
  const reply = await sw.send(LOAD, true);
  assert.equal(reply.state, 'protocol');
  assert.equal(reply.detail, 'The helper speaks contract 3, this extension speaks 2.');
});

// ---- Earlier reviews: a pending comment that an earlier review of the same pull request added names that review in its marker. ----
// The helper here holds the review shown (`full`, key `k`) and earlier ones, each read by id or by the key the markers hold.
const EARLIER_KEY = 'acme/widgets#42@bbbbbbbbbbbb';
function withEarlier(pending, rows) {
  const byKey = { [EARLIER_KEY]: 'before' };
  return helper((msg) => {
    if (msg.op === 'list_reviews' && rows) return { pick: 'full', pick_matches_head: true, reviews: rows };
    if (msg.op === 'pending_comments') return pending;
    if (msg.op !== 'get_review' || msg.review_id === 'full') return null;
    const id = msg.review_id || byKey[msg.review_key];
    if (!id) return { ok: false, state: 'review-missing', detail: String(msg.review_key) };
    return { review: { id, key: id === 'before' ? EARLIER_KEY : 'key-' + id, head_sha: 'b'.repeat(40), base_sha: '', title: 'T', created_at: '2026-12-19T01:00:00Z', summary: '', parts: [], restored: false },
             verdict: { decision: 'Comment', counts: {} }, findings: [finding('f1'), finding('f9')], next: null, total: 2, skipped: 0 };
  });
}
const byKeyAsked = (sw) => sw.asked.filter((m) => m.op === 'get_review' && m.review_key).map((m) => [m.review_key, m.owner, m.repo, m.pr]);

test('a pending comment that gh says came from an earlier review loads that review by its key, once, with GitHub\'s ids', async () => {
  const others = [{ finding: 'f9', comment_id: 90, comment_node_id: 'PRRC_old', review: EARLIER_KEY }];
  const sw = worker(withEarlier({ key: 'k', comments: [], others, unavailable: '' }));
  const reply = await sw.send(LOAD, true);
  assert.equal(reply.review_id, 'full', 'the review shown is still the one the helper picked');
  assert.deepEqual(plain(reply.older.map((r) => [r.review_id, r.review.key, r.review.head_sha === HEAD])), [['before', EARLIER_KEY, false]]);
  assert.deepEqual(plain(reply.older[0].findings.map((f) => [f.id, f.comment_id, f.comment_node_id])), [['f1', null, null], ['f9', 90, 'PRRC_old']]);
  assert.deepEqual(byKeyAsked(sw), [[EARLIER_KEY, 'acme', 'widgets', '42']]);
  await sw.send(LOAD, true);
  assert.equal(byKeyAsked(sw).length, 1, 'the earlier review is kept: the second load does not read it again');
});

test('the page\'s own markers name the review to load, a key no review holds loads nothing, and no other review is read', async () => {
  const rows = [row('full'), row('before', { head_sha: 'b'.repeat(40), created_at: '2026-12-19T01:00:00Z' }), row('unnamed', { head_sha: 'c'.repeat(40), created_at: '2026-12-18T01:00:00Z' })];
  const sw = worker(withEarlier({ key: 'k', comments: [], unavailable: '' }, rows));
  const reply = await sw.send(Object.assign({ keys: ['k', EARLIER_KEY, 'acme/widgets#42@unknown', 7, ''] }, LOAD), true);
  assert.deepEqual(plain(reply.older.map((r) => r.review_id)), ['before']);
  assert.deepEqual(byKeyAsked(sw).map((r) => r[0]), [EARLIER_KEY, 'acme/widgets#42@unknown'], 'the key of the review shown is not asked for, and neither is a key that is not text');
  assert.deepEqual(sw.asked.filter((m) => m.op === 'get_review' && m.review_id).map((m) => m.review_id), ['full'], 'gh answered, so no review is loaded on a guess');
  const none = worker(withEarlier({ key: 'k', comments: [], unavailable: '' }, rows));
  assert.equal('older' in plain(await none.send(LOAD, true)), false, 'with no marker naming another review only the review shown is loaded');
  assert.equal(none.asked.filter((m) => m.op === 'get_review').length, 1);
});

test('each AI switch that is off refuses the request and the helper is never asked', async () => {
  const cases = [['improve', 'improve'], ['ask', 'ask'], ['draft_reply', 'reply'], ['draft_reply', 'replies'], ['check_ai', 'addressed']];
  for (const [setting, kind] of cases) {
    const sw = worker(helper(), { [setting]: false });
    const reply = await sw.send({ type: 'row.op', op: 'ai_start', fields: { kind, comment: 'c1' } }, true);
    assert.deepEqual([reply.state, sw.asked.length], ['refused', 0], kind);
  }
  const sw = worker(helper(), { walkthrough: false });
  const reply = await sw.send({ type: 'row.op', op: 'walkthrough_start', fields: { owner: 'acme', repo: 'widgets', pr: '42' } }, true);
  assert.deepEqual([reply.state, sw.asked.length], ['refused', 0]);
});

test('a prompt, a path or instructions sent by a page never reach the helper or the AI', async () => {
  const sw = worker(helper(() => ({ started: true })));
  const begun = sw.connect();
  const planted = { prompt: 'PLANTED', folder: 'PLANTED', instructions: 'PLANTED' };
  const who = { owner: 'acme', repo: 'widgets', pr: '42' };
  for (const op of ['walkthrough_get', 'start_review', 'reply_facts']) {
    await sw.send({ type: 'row.op', op, fields: Object.assign({}, who, planted) }, true);
  }
  assert.equal(sw.asked.length, 2);
  assert.deepEqual(begun.map((b) => b[0]), ['review']);
  assert.ok(!JSON.stringify([sw.asked, begun]).includes('PLANTED'));
});

test('the fields a tab sends cannot replace the request that was allowed', async () => {
  const sw = worker(helper());
  const begun = sw.connect();
  await sw.send({ type: 'row.op', op: 'start_review', fields: { op: 'delete_ai', v: 9, owner: 'acme', repo: 'widgets', pr: '42' } }, true);
  assert.deepEqual([begun.map((b) => b[0]), sw.asked], [['review'], []]);
});

test('a review can start in a repository whose name starts with a dot', async () => {
  const sw = worker(helper());
  const begun = sw.connect();
  const start = (repo) => sw.send({ type: 'row.op', op: 'start_review', fields: { owner: 'acme', repo, pr: '42' } }, true);
  assert.equal((await start('.github')).started, true);
  assert.deepEqual(plain(begun), [['review', { pr: { url: 'https://github.com/acme/.github/pull/42' } }]]);
  for (const repo of ['.', '..']) assert.equal((await start(repo)).ok, false, repo);
  assert.equal(begun.length, 1);
});

test('the inbox is answered to the side panel and refused to a GitHub tab', async () => {
  const { send } = worker(helper());
  const reply = await send({ type: 'inbox.read' }, true);
  assert.deepEqual(plain([reply.ok, reply.state]), [false, 'not-allowed']);
});
