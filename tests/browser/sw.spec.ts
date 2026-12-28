'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..', '..', 'extension');
const plain = (value: any) => JSON.parse(JSON.stringify(value));

const HEAD = 'a'.repeat(40);
const ID = 'abcdefghijklmnopabcdefghijklmnop';

function worker(host: any, stored?: any, agreed = true, allowed = true) {
  const asked: any[] = [];
  const listeners: any[] = [];
  const event = () => ({ addListener() {} });
  const chrome = {
    runtime: {
      id: ID, lastError: undefined, onInstalled: event(), onStartup: event(), onConnect: event(),
      onMessage: { addListener: (fn: any) => listeners.push(fn) },
      sendNativeMessage(name: string, msg: any, done: any) {
        if (!String(msg.op).startsWith('settings_')) asked.push(msg);      // the settings file is kept in step alongside: tests/unit/settings-file.test.cts
        const reply = host(msg);
        setImmediate(() => done(reply ? Object.assign({ v: 2, ok: true }, reply) : { v: 2, ok: false, state: 'bad-op', detail: String(msg.op) }));
      },
    },
    storage: { local: { get: (key: any, done: any) => done(key === 'prr.consent' && !agreed ? {} : key === 'prr.consent' ? { 'prr.consent': { version: 1 } } : stored ? { 'prr.settings': stored } : {}), set() {} }, onChanged: event() },
  };
  const session: Record<string, unknown> = {};
  (chrome.storage as any).session = {
    get: async (key: string) => (key in session ? { [key]: session[key] } : {}),
    set: async (items: object) => { Object.assign(session, JSON.parse(JSON.stringify(items))); },
    remove: async (keys: string[]) => { keys.forEach((k) => delete session[k]); },
  };
  if (!allowed) delete (chrome.runtime as any).sendNativeMessage;
  const context = { chrome, console, setTimeout };
  (context as any).self = context;
  (context as any).importScripts = (...files: any[]) => files.forEach((f) => vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), context, { filename: f }));
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8'), context, { filename: 'sw.js' });
  assert.equal(listeners.length, 1);
  const send = (msg: any, fromPage: any) => new Promise((resolve) => {
    const sender = { id: ID, url: fromPage ? 'https://github.com/acme/widgets/pull/42' : 'chrome-extension://' + ID + '/panel/panel.html' };
    listeners[0](Object.assign({ v: 2 }, msg), sender, resolve);
  });
  const from = (url: string, msg: any) => new Promise((resolve) => listeners[0](Object.assign({ v: 2 }, msg), { id: ID, url, tab: { url } }, resolve));
  return { send, asked, from, session };
}

const row = (id: any, extra?: any) => Object.assign({ id, owner: 'acme', repo: 'widgets', pr: '42', head_sha: HEAD, created_at: '2026-12-20T01:00:00Z', findings: 1, parts: [], restored: false }, extra);
const finding = (id: any) => ({ id, path: 'src/a.ts', line: 3, headline: 'H ' + id });
const LOAD = { type: 'review.load', owner: 'acme', repo: 'widgets', pr: '42', head: HEAD };

function helper(over?: any) {
  return (msg: any) => {
    const made = over && over(msg);
    if (made) return made;
    if (msg.op === 'list_reviews') {
      return { pick: 'full', pick_matches_head: true,
               reviews: [row('restored', { created_at: '2026-12-20T02:00:00Z', restored: true }), row('full', { parts: ['story', 'coverage'] })] };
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
  assert.equal((reply as any).ok, true);
  assert.equal((reply as any).review_id, 'full');
  assert.equal((reply as any).review.id, 'full');
  assert.deepEqual([(reply as any).left_out, (reply as any).stale, (reply as any).pending_unavailable], [1, false, '']);
  assert.deepEqual(plain((reply as any).findings.map((f: any) => [f.id, f.comment_id])), [['f1', 7]]);
  assert.equal('decisions' in (reply as any), false);
  const list = sw.asked.find((m) => m.op === 'list_reviews');
  assert.deepEqual([list.head, list.caller, list.v], [HEAD, 'github', 2]);
  assert.deepEqual(sw.asked.filter((m) => m.op === 'get_review').map((m) => m.review_id), ['full']);
});

test('the service worker has no rule of its own: a row the helper did not pick is never loaded', async () => {
  const empty = worker(helper((msg: any) => msg.op === 'list_reviews' ? { pick: '', reviews: [] } : null));
  const none = await empty.send(LOAD, true);
  assert.deepEqual([(none as any).ok, (none as any).state, (none as any).detail], [false, 'no-review', 'acme/widgets#42']);
  const broken = { 'no pick': { pick: '', reviews: [row('restored')] }, 'a pick that is not listed': { pick: 'gone', reviews: [row('restored')] },
                   'no pick field': { reviews: [row('restored')] }, 'a list that is not a list': { pick: 'x', reviews: 'no' } };
  for (const [name, list] of Object.entries(broken)) {
    const sw = worker(helper((msg: any) => msg.op === 'list_reviews' ? list : null));
    assert.equal((((await sw.send(LOAD, true))) as any).state, 'host-error', name);
    assert.equal(sw.asked.some((m) => m.op === 'get_review'), false, name);
  }
});

test('a review picked for another commit is marked stale', async () => {
  const other = 'b'.repeat(40);
  const sw = worker(helper((msg: any) => msg.op === 'list_reviews' ? { pick: 'old', pick_matches_head: false, reviews: [row('old', { head_sha: other })] } : null));
  const reply = await sw.send(LOAD, true);
  assert.deepEqual([(reply as any).review_id, (reply as any).stale], ['old', true]);
});

test('a page of GitHub is refused the removed requests', async () => {
  const sw = worker(helper());
  for (const op of ['since', 'delete_kind', 'decisions']) {
    assert.equal((((await sw.send({ type: 'row.op', op, fields: {} }, true))) as any).state, 'bad-op', op);
  }
  assert.deepEqual(sw.asked, []);
});

test('an old tab that asks to add or delete comments gets bad-op, and the helper is never asked', async () => {
  const sw = worker(helper());
  for (const op of ['add_comments', 'delete_stale_comments']) {
    assert.equal((((await sw.send({ type: 'row.op', op, fields: {} }, true))) as any).state, 'bad-op', op);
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
  return new Promise<void>((resolve) => setImmediate(() => setImmediate(() => { assert.equal(answered, false); assert.deepEqual(sw.asked, []); resolve(); })));
});

test('a helper that answers in another contract is named as a mismatch', async () => {
  const sw = worker(() => ({ v: 3 }));
  const reply = await sw.send(LOAD, true);
  assert.equal((reply as any).state, 'protocol');
  assert.equal((reply as any).detail, 'The helper speaks contract 3, this extension speaks 2.');
  assert.equal((reply as any).helper, 3);
});

test('before the helper is allowed, a request says the helper is missing', async () => {
  const sw = worker(helper(), undefined, true, false);
  assert.equal(((await sw.send(LOAD, true)) as any).state, 'host-missing');
});

test('a helper that does not know a request is named as older', async () => {
  const sw = worker(() => undefined);
  const reply = await sw.send(LOAD, true) as any;
  assert.deepEqual([reply.state, reply.helper], ['protocol', 2]);
});

// ---- Earlier reviews: a pending comment that an earlier review of the same pull request added names that review in its marker. ----
// The helper here holds the review shown (`full`, key `k`) and earlier ones, each read by id or by the key the markers hold.
const EARLIER_KEY = 'acme/widgets#42@bbbbbbbbbbbb';
function withEarlier(pending: any, rows?: any) {
  const byKey = { [EARLIER_KEY]: 'before' };
  return helper((msg: any) => {
    if (msg.op === 'list_reviews' && rows) return { pick: 'full', pick_matches_head: true, reviews: rows };
    if (msg.op === 'pending_comments') return pending;
    if (msg.op !== 'get_review' || msg.review_id === 'full') return null;
    const id = msg.review_id || (byKey as any)[msg.review_key];
    if (!id) return { ok: false, state: 'review-missing', detail: String(msg.review_key) };
    return { review: { id, key: id === 'before' ? EARLIER_KEY : 'key-' + id, head_sha: 'b'.repeat(40), base_sha: '', title: 'T', created_at: '2026-12-19T01:00:00Z', summary: '', parts: [], restored: false },
             verdict: { decision: 'Comment', counts: {} }, findings: [finding('f1'), finding('f9')], next: null, total: 2, skipped: 0 };
  });
}
const byKeyAsked = (sw: import('playwright').Worker) => (sw as any).asked.filter((m: any) => m.op === 'get_review' && m.review_key).map((m: any) => [m.review_key, m.owner, m.repo, m.pr]);

test('a pending comment that gh says came from an earlier review loads that review by its key, once, with GitHub\'s ids', async () => {
  const others = [{ finding: 'f9', comment_id: 90, comment_node_id: 'PRRC_old', review: EARLIER_KEY }];
  const sw = worker(withEarlier({ key: 'k', comments: [], others, unavailable: '' }));
  const reply = await sw.send(LOAD, true);
  assert.equal((reply as any).review_id, 'full', 'the review shown is still the one the helper picked');
  assert.deepEqual(plain((reply as any).older.map((r: any) => [r.review_id, r.review.key, r.review.head_sha === HEAD])), [['before', EARLIER_KEY, false]]);
  assert.deepEqual(plain((reply as any).older[0].findings.map((f: any) => [f.id, f.comment_id, f.comment_node_id])), [['f1', null, null], ['f9', 90, 'PRRC_old']]);
  assert.deepEqual(byKeyAsked((sw as any)), [[EARLIER_KEY, 'acme', 'widgets', '42']]);
  await sw.send(LOAD, true);
  assert.equal(byKeyAsked((sw as any)).length, 1, 'the earlier review is kept: the second load does not read it again');
});

test('the page\'s own markers name the review to load, a key no review holds loads nothing, and no other review is read', async () => {
  const rows = [row('full'), row('before', { head_sha: 'b'.repeat(40), created_at: '2026-12-19T01:00:00Z' }), row('unnamed', { head_sha: 'c'.repeat(40), created_at: '2026-12-18T01:00:00Z' })];
  const sw = worker(withEarlier({ key: 'k', comments: [], unavailable: '' }, rows));
  const reply = await sw.send(Object.assign({ keys: ['k', EARLIER_KEY, 'acme/widgets#42@unknown', 7, ''] }, LOAD), true);
  assert.deepEqual(plain((reply as any).older.map((r: any) => r.review_id)), ['before']);
  assert.deepEqual(byKeyAsked((sw as any)).map((r: any) => r[0]), [EARLIER_KEY, 'acme/widgets#42@unknown'], 'the key of the review shown is not asked for, and neither is a key that is not text');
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
    assert.deepEqual([(reply as any).state, sw.asked.length], ['refused', 0], kind);
  }
});

test('a prompt, a path or instructions sent by a page never reach the helper', async () => {
  const sw = worker(helper(() => ({ started: true })));
  const planted = { prompt: 'PLANTED', folder: 'PLANTED', instructions: 'PLANTED' };
  const who = { owner: 'acme', repo: 'widgets', pr: '42' };
  for (const op of ['start_review', 'reply_facts']) {
    await sw.send({ type: 'row.op', op, fields: Object.assign({}, who, planted) }, true);
  }
  assert.equal(sw.asked.length, 2);
  assert.ok(!JSON.stringify(sw.asked).includes('PLANTED'));
});

test('the fields a tab sends cannot replace the request that was allowed', async () => {
  const sw = worker(helper((m: any) => (m.op === 'hello' ? { commands: 'ok' } : { opened: true })));
  await sw.send({ type: 'row.op', op: 'start_review', fields: { op: 'comment_update', v: 9, owner: 'acme', repo: 'widgets', pr: '42' } }, true);
  assert.deepEqual(sw.asked.filter((m) => m.op !== 'hello').map((m) => [m.op, m.v]), [['start_review', 2]]);
});

test('a review can start in a repository whose name starts with a dot', async () => {
  const sw = worker(helper((m: any) => (m.op === 'hello' ? { commands: 'ok' } : { started: true })));
  const asked = () => sw.asked.filter((m) => m.op !== 'hello');
  const start = (repo: any) => sw.send({ type: 'row.op', op: 'start_review', fields: { owner: 'acme', repo, pr: '42' } }, true);
  assert.equal((((await start('.github'))) as any).ok, true);
  assert.deepEqual(asked().map((m) => [m.op, m.repo]), [['start_review', '.github']]);
  for (const repo of ['.', '..']) assert.equal((((await start(repo))) as any).ok, false, repo);
  assert.equal(asked().length, 1);
});

test('the inbox is answered to the side panel and refused to a GitHub tab', async () => {
  const { send } = worker(helper());
  const reply = await send({ type: 'inbox.read' }, true);
  assert.deepEqual(plain([(reply as any).ok, (reply as any).state]), [false, 'not-allowed']);
});

test('a page may only ask about the pull request its tab shows', async () => {
  const sw = worker(helper());
  const reply = await sw.from('https://github.com/acme/other/pull/1', { type: 'row.op', op: 'review_status', fields: { owner: 'acme', repo: 'widgets', pr: '42' } });
  assert.equal((reply as any).ok, false);
  assert.equal(sw.asked.length, 0);
});

test('a page gets the files of its own pull request as the helper sends them', async () => {
  const files = [{ path: 'src/a.ts', state: 'viewed' }, { path: 'src/b.ts', state: 'changed' }];
  const sw = worker(helper((m: any) => (m.op === 'pr_files' ? { head: 'a'.repeat(40), files } : null)));
  const ask = (pr: string) => sw.from('https://github.com/acme/widgets/pull/42/files', { type: 'row.op', op: 'pr_files', fields: { owner: 'acme', repo: 'widgets', pr } });
  assert.deepEqual(plain((await ask('42') as any).files), files);
  assert.equal((await ask('43') as any).ok, false);
  assert.equal(sw.asked.filter((m) => m.op === 'pr_files').length, 1);
});

test('the conversations of a pull request reach the page, and are kept for a revisit', async () => {
  const threads = [{ id: 'T1', resolved: false, outdated: false, pending: false, started_mine: false, authors: ['sam'], last_id: 1, last_mine: false, last_other_id: 1 }];
  const sw = worker(helper((msg: any) => (msg.op === 'pr_comments' ? { own: true, comments: [], threads } : null)));
  const ask = (more?: any) => sw.send({ type: 'row.op', op: 'pr_comments', fields: Object.assign({ owner: 'acme', repo: 'widgets', pr: '42' }, more) }, false);
  const reply: any = await ask();
  assert.deepEqual(plain([reply.own, reply.threads]), [true, threads]);
  const again: any = await ask({ cached: true });
  assert.deepEqual(plain(again.last.threads), threads);
});

test('only the last ten pull requests read are kept for a revisit', async () => {
  const sw = worker(helper((msg: any) => (msg.op === 'pr_comments' ? { comments: [] } : null)));
  for (let pr = 1; pr <= 12; pr += 1) await sw.send({ type: 'row.op', op: 'pr_comments', fields: { owner: 'acme', repo: 'widgets', pr: String(pr) } }, false);
  const kept = Object.keys(sw.session).filter((k) => k.startsWith('prr.last.'));
  assert.deepEqual(kept.map((k) => Number(k.split('#')[1])).sort((a, b) => a - b), [3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
});

test('two parts of a page asking for the same review at once have it read once', async () => {
  const sw = worker(helper());
  const [one, two]: any[] = await Promise.all([sw.send({ ...LOAD, keys: [] }, true), sw.send(LOAD, true)]);
  assert.deepEqual(plain(one), plain(two));
  assert.equal(one.ok, true);
  const ops = sw.asked.map((m: any) => m.op);
  assert.deepEqual(ops.filter((op: string, at: number) => ops.indexOf(op) !== at), []);
});

test('the settings file is read when a pull request asks something, not on every start of the worker, and at most every few minutes', async () => {
  let reads = 0;
  const host = (over: any) => (msg: any) => { if (msg.op === 'settings_read') { reads++; return null; } return helper(over)(msg); };
  const soon = () => new Promise((done) => setTimeout(done, 30));
  const sw = worker(host(null));
  await soon();
  assert.equal(reads, 0, 'the start alone asks nothing');
  await Promise.all([sw.send(LOAD, true), sw.send(LOAD, true)]);
  await soon();
  assert.equal(reads, 1);
  await sw.send(LOAD, true);
  await soon();
  assert.equal(reads, 1);
  // a new worker of the same browser remembers when that was
  const next = worker(host(null));
  Object.assign(next.session, sw.session);
  await next.send(LOAD, true);
  await soon();
  assert.equal(reads, 1);
});

test('before you agree, nothing reads the settings file', async () => {
  let reads = 0;
  const sw = worker((msg: any) => { if (msg.op === 'settings_read') reads++; return null; }, undefined, false);
  sw.send(LOAD, true);
  await new Promise((done) => setTimeout(done, 50));
  assert.equal(reads, 0);
});
