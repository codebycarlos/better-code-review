'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const { test } = require('node:test');
const LIB = path.join(__dirname, '..', '..', 'extension', 'lib');
require(path.join(LIB, 'answer-json.js'));
require(path.join(LIB, 'walkthrough-answers.js'));
require(path.join(LIB, 'walkthrough.js'));
const WALK = globalThis.PRR_WALK;

const HEAD = 'a'.repeat(40), NEXT = 'b'.repeat(40);
const output = { head_sha: HEAD, summary: 'Clearing resets the total.', commits: [{ sha: HEAD, title: 'reset the total' }],
  files: [{ path: 'src/a.ts', status: 'removed', diff: '@@ -1,2 +1,2 @@\n one\n-two\n+three' }],
  changes: [{ title: 'Reset', files: [{ path: 'src/a.ts' }], commits: [{ sha: HEAD, title: 'reset the total' }] }],
  not_read: [{ path: 'big.ts', why: 'The change is too large to read.' }] };

const jobs: any = {};
let made = 0;
(globalThis as any).PRR_PROVIDER = {
  hello: async (): Promise<any> => ({ state: 'ready', jobs: ['walkthrough'] }),
  begin: async () => { const job = 'job-' + (++made); jobs[job] = { job, state: 'running' }; return { ok: true, job }; },
  peek: async (job: any) => jobs[job] || null,
  stop: async (job: any) => { delete jobs[job]; }
};
const host = (answers: any) => async (op: any, more: any) => answers(op, more || {});
const who = (pr: any) => ({ owner: 'acme', repo: 'widgets', pr, head: HEAD });
const none = host(() => ({ ok: false }));

test('an answer becomes a walkthrough that passes the checks, with its commits', () => {
  const entry: any = WALK.entryOf(output, null);
  assert.deepEqual(entry.files[0], { path: 'src/a.ts', status: 'deleted', lines: [['@', 1, '@@ -1,2 +1,2 @@'], [' ', 1, 'one'], ['-', 2, 'two'], ['+', 2, 'three']] });
  assert.deepEqual(entry.not_read, ['big.ts']);
  const checked: any = globalThis.PRR_WALKTHROUGH.check(entry);
  assert.equal(checked.ok, true);
  assert.ok(JSON.stringify(checked.view).includes('reset the total'));
});

test('start, running, done, kept, and counted once the page has a new head', async () => {
  assert.deepEqual(await WALK.start(who('1'), none), { started: true, head: HEAD });
  assert.equal((await WALK.get(who('1'), none)).run.state, 'running');
  await WALK.done('job-' + made, 'https://github.com/acme/widgets/pull/1', { ok: true, output });
  delete jobs['job-' + made];
  const got = await WALK.get(who('1'), none);
  assert.deepEqual([got.answer_command, got.run, got.walkthrough.head, got.stale], ['ok', null, HEAD, false]);
  let asked;
  const later = await WALK.get(Object.assign(who('1'), { head: NEXT }), host((op: any, more: any) => { asked = more.made; return { ok: true, counted: true, stale: true, since: 2 }; }));
  assert.deepEqual([asked, later.stale, later.since], [{ head: HEAD, commits: [HEAD] }, true, 2]);
});

test('a lost job says so, and one the helper saved before still shows', async () => {
  await WALK.start(who('2'), none);
  delete jobs['job-' + made];
  const saved = { head: HEAD };
  const got = await WALK.get(who('2'), host(() => ({ ok: true, walkthrough: saved, stale: false, since: 0 })));
  assert.deepEqual([got.run.state, got.run.code, got.walkthrough], ['failed', 'lost', saved]);
});

test('cancel stops the job', async () => {
  await WALK.start(who('3'), none);
  assert.deepEqual(await WALK.cancel(who('3'), none), { cancelled: true });
  assert.equal(jobs['job-' + made], undefined);
});

test('with no helper and nothing kept, the failure is passed on, so nothing is offered', async () => {
  assert.deepEqual(await WALK.get(who('4'), none), { ok: false });
});

test('a removed walkthrough stays removed, the one the helper saved too', async () => {
  await WALK.start(who('5'), none);
  await WALK.done('job-' + made, 'https://github.com/acme/widgets/pull/5', { ok: true, output });
  delete jobs['job-' + made];
  await WALK.cancel(Object.assign(who('5'), { remove: true }), none);
  const got = await WALK.get(who('5'), host(() => ({ ok: true, walkthrough: { head: HEAD } })));
  assert.deepEqual([got.walkthrough, got.run], [null, null]);
});
