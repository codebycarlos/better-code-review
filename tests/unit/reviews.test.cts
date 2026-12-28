'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const { test } = require('node:test');
require(path.join(__dirname, '..', '..', 'extension', 'lib', 'reviews.js'));
const REVIEWS = globalThis.PRR_REVIEWS;

const HEAD = 'a'.repeat(40);
const who = { owner: 'acme', repo: 'widgets', pr: '42', head: HEAD };
const finding = { id: 'f1', path: 'src/a.ts', line: 3, title: 'Total is kept', body: 'The total is not reset.', comment: { result: 'not_added', why: 'No pending review.' } };
const review = { id: 'r1', state: 'done', head_sha: HEAD, created_at: new Date().toISOString(), verdict: 'request_changes', findings: [finding], checks: [{ name: 'Bugs', state: 'ran', findings: ['f1'] }] };

let ai: any, kept: any, begun: any;
(globalThis as any).PRR_PROVIDER = {
  hello: async () => ai,
  begin: async (job: any, input: any) => {
    begun.push([job, input]);
    if (ai.state !== 'ready') return { ok: false, state: ai.state, detail: ai.detail };
    return { ok: true, output: job === 'reviews' ? { reviews: kept, unread: [] } : { id: 'r2' } };
  }
};
const reset = (reviews: any, jobs?: any) => { ai = { state: 'ready', jobs: jobs || ['review', 'reviews', 'stop'] }; kept = reviews; begun = []; };
const none = async () => ({ ok: false, state: 'no-helper' });

test('the connected AI\'s review is listed and read in the shape the pages draw', async () => {
  reset([review]);
  const listed = await REVIEWS.list(who, none);
  assert.deepEqual([listed.pick, listed.pick_matches_head], ['r1', true]);
  const got = await REVIEWS.get(Object.assign({ review_id: 'r1' }, who), none);
  assert.deepEqual([got.verdict.decision, got.findings[0].headline, got.findings[0].not_added], ['Request changes', 'Total is kept', true]);
  const tab = await REVIEWS.getPart(Object.assign({ part: 'tab', review_id: 'r1' }, who), none);
  assert.deepEqual(tab.data.checks.map((c: any) => [c.name, c.found_count]), [['Bugs', 1]]);
  assert.deepEqual(await REVIEWS.bodies(who), { r1: { f1: finding.body } });
  const status = await REVIEWS.status(who, none);
  assert.deepEqual([status.running, status.review.id, status.comments.state], [null, 'r1', 'partial']);
  assert.equal(status.comments.reason, 'No pending review.');
});

test('with no review of its own the helper\'s saved ones are asked for', async () => {
  reset([]);
  const asked: any[] = [];
  const saved = async (op: any) => { asked.push(op); return { ok: true, pick: 'old', reviews: [] }; };
  assert.equal((await REVIEWS.list(who, saved)).pick, 'old');
  await REVIEWS.get(Object.assign({ review_id: 'old' }, who), saved);
  assert.deepEqual(asked, ['list_reviews', 'get_review']);
});

test('start asks the AI for the whole pull request and refuses a review of new commits it does not offer', async () => {
  reset([review]);
  assert.deepEqual(await REVIEWS.start(who, false, none), { ok: true, started: true, id: 'r2' });
  assert.deepEqual(begun.at(-1), ['review', { pr: { url: 'https://github.com/acme/widgets/pull/42' } }]);
  assert.equal((await REVIEWS.start(who, true, none)).reason, 'since');
  reset([], ['walkthrough']);
  assert.deepEqual([(await REVIEWS.start(who, false, none)).reason, await REVIEWS.command()], ['no-command', 'missing']);
  assert.equal(begun.length, 0);
});

test('a review of new commits starts after your last submitted review, or covers everything after a force push', async () => {
  const jobs = ['review', 'review_since', 'reviews', 'stop'];
  const pr = { url: 'https://github.com/acme/widgets/pull/42' };
  const sha = 'b'.repeat(40);
  const checked = (more: any) => async (op: any) => (op === 'since_check' ? Object.assign({ ok: true, review: { sha }, force_pushed: false }, more) : { ok: false, state: 'no-helper' });
  for (const [more, given] of [[{}, { pr, since_sha: sha }], [{ force_pushed: true }, { pr }], [{ review: null }, { pr }]] as any[]) {
    reset([review], jobs);
    await REVIEWS.start(who, true, checked(more));
    assert.deepEqual(begun.at(-1), ['review', given]);
  }
  reset([], jobs);
  assert.equal((await REVIEWS.start(who, true, checked({ ok: false }))).reason, 'github');
  assert.deepEqual(begun.map((b: any) => b[0]), ['reviews']);
});

test('when GitHub cannot be read, a review of new commits starts from the AI\'s own last review', async () => {
  const jobs = ['review', 'review_since', 'reviews', 'stop'];
  for (const host of [none, async (op: any) => (op === 'since_check' ? { ok: false, message: 'gh failed' } : { ok: false })]) {
    reset([review], jobs);
    assert.equal((await REVIEWS.start(who, true, host)).started, true);
    assert.deepEqual(begun.at(-1), ['review', { pr: { url: 'https://github.com/acme/widgets/pull/42' }, since_sha: HEAD }]);
  }
});

test('cancel stops the running review', async () => {
  reset([Object.assign({}, review, { state: 'running' })]);
  assert.deepEqual(await REVIEWS.cancel(who, none), { ok: true, cancelled: true });
  assert.deepEqual(begun.at(-1), ['stop', { pr: { url: 'https://github.com/acme/widgets/pull/42' }, id: 'r1' }]);
});

test('a reviewer command in commands.json wins over the connected AI', async () => {
  reset([review]);
  const asked: any[] = [];
  const commanded = async (op: any, more: any) => {
    asked.push([op, more]);
    if (op === 'hello') return { ok: true, commands: 'ok' };
    if (op === 'review_status') return { ok: true, commands: 'ok', running: { stage: 'Reading' }, review: null, last: null };
    return { ok: true, started: true, cancelled: true };
  };
  await REVIEWS.start(who, true, commanded);
  await REVIEWS.cancel(who, commanded);
  assert.equal((await REVIEWS.status(who, commanded)).running.stage, 'Reading');
  assert.deepEqual(asked.map((a) => a[0]), ['hello', 'start_review', 'cancel_review', 'review_status']);
  assert.deepEqual(asked[1][1], { since_review: true });
  assert.equal(begun.length, 0);
});

test('with no command, a saved review keeps its decision and last run', async () => {
  reset([]);
  const old = { id: 'old', decision: 'Approve' };
  const got = await REVIEWS.status(who, async () => ({ ok: true, commands: 'missing', running: null, review: old, last: { state: 'failed' }, comments: null, unreadable: [] }));
  assert.deepEqual([got.review, got.last.state, got.commands], [old, 'failed', 'ok']);
});

test('the walkthrough gets the ticket of the connected review, unless a command saved a newer one', async () => {
  reset([Object.assign({}, review, { ticket: { state: 'read', title: 'Total', points: [{ text: 'Keep it', state: 'met' }] } })]);
  assert.deepEqual(await REVIEWS.ticket(who, none), { state: 'read', title: 'Total', url: '', answer: '', points: [{ text: 'Keep it', state: 'met', note: '' }] });
  const newer = async () => ({ ok: true, pick: 'mine', reviews: [{ id: 'mine', created_at: '2099-01-01T00:00:00Z' }] });
  assert.equal(await REVIEWS.ticket(who, newer), null);
  reset([review]);
  assert.equal(await REVIEWS.ticket(who, none), null);
});

test('reading and starting reviews tells the side panel\'s list', async () => {
  const told: any[] = [];
  (globalThis as any).PRR_SEEN = { review: async (_where: any, run: any, watched: boolean) => { told.push([run, watched]); } };
  reset([review]);
  await REVIEWS.status(who, none);
  await REVIEWS.follow(who, false);
  await REVIEWS.start(who, false, none);
  delete (globalThis as any).PRR_SEEN;
  const done = { id: 'r1', state: 'done', findings: 1 };
  assert.deepEqual(told, [[done, true], [done, false], [{ id: 'r2', state: 'running', findings: 0 }, true]]);
});

test('the checks tab keeps a ticket that could not be read, with its link', async () => {
  reset([Object.assign({}, review, { ticket: { state: 'not_read', title: 'Total', url: 'https://tickets.example/7' } })]);
  const tab = await REVIEWS.getPart(Object.assign({ part: 'tab', review_id: 'r1' }, who), none);
  assert.deepEqual(tab.data.ticket, { state: 'not_read', title: 'Total', url: 'https://tickets.example/7', points: [] });
  reset([Object.assign({}, review, { ticket: { state: 'none' } })]);
  assert.equal((await REVIEWS.getPart(Object.assign({ part: 'tab', review_id: 'r1' }, who), none)).data.ticket, null);
});

test('where a convention comes from reaches the pages', async () => {
  const convention = { title: 'Totals reset', url: 'https://example.com/c', source: 'AGENTS.md' };
  reset([Object.assign({}, review, { findings: [Object.assign({}, finding, { convention })], conventions: { state: 'used', list: [Object.assign({ state: 'followed' }, convention)] } })]);
  const got = await REVIEWS.get(Object.assign({ review_id: 'r1' }, who), none);
  assert.deepEqual([got.findings[0].convention_url, got.findings[0].convention_source], [convention.url, convention.source]);
  const tab = await REVIEWS.getPart(Object.assign({ part: 'conventions', review_id: 'r1' }, who), none);
  assert.deepEqual([tab.data.conventions[0].url, tab.data.conventions[0].source], [convention.url, convention.source]);
});

test('a review that has been quiet for two hours has failed', async () => {
  const hours = (n: number) => new Date(Date.now() - n * 3600000).toISOString();
  reset([Object.assign({}, review, { state: 'running', created_at: hours(3), updated_at: hours(1) })]);
  assert.ok((await REVIEWS.status(who, none)).running);
  reset([Object.assign({}, review, { state: 'running', created_at: hours(3) })]);
  const status = await REVIEWS.status(who, none);
  assert.equal(status.running, null);
  assert.match(JSON.stringify(status), /ended without saying why/);
});

test('reviews that cannot be read say why, and stopping does not claim there was nothing to stop', async () => {
  reset([]);
  const fine = (globalThis as any).PRR_PROVIDER.begin;
  (globalThis as any).PRR_PROVIDER.begin = async () => ({ ok: false, state: 'setup', detail: 'Sign in first.' });
  try {
    const status = await REVIEWS.status(who, async () => ({ ok: true, commands: 'missing' }));
    assert.deepEqual([status.unreadable, status.fix], [[{ file: 'Review', reason: 'Sign in first.' }], 'setup']);
    assert.equal((await REVIEWS.cancel(who, none)).detail, 'Sign in first.');
  } finally { (globalThis as any).PRR_PROVIDER.begin = fine; }
});
