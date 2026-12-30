// bun test ./helper/adapters/claude/tests. Fake claude and gh, a throwaway HOME, no network.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { listReviews } from '../../../ops/store.ts';

const HERE = import.meta.dirname;
const URL = 'https://github.com/acme/app/pull/12';
const PR = { url: URL, head_sha: null };
const comment = (key: string) => ({ key, id: null, path: null, line: null, start_line: null, side: null, diff_hunk: null, convention: null,
  thread: [{ author: 'sam', mine: false, body: 'Is the total right?' }] });
let home: string;
let env: Record<string, string>;

beforeEach(() => {
  home = mkdtempSync(path.join(tmpdir(), 'bcr-test-'));
  const bin = path.join(home, '.local', 'bin');
  mkdirSync(bin, { recursive: true });
  for (const name of ['claude', 'gh']) {
    writeFileSync(path.join(bin, name), `#!/bin/sh\nexec "${process.execPath}" "${HERE}/fake_${name}.ts" "$@"\n`, { mode: 0o755 });
  }
  env = { HOME: home, PATH: `${bin}:/usr/bin:/bin` };
});
afterEach(() => rmSync(home, { recursive: true, force: true }));

async function output(job: string, input: object): Promise<any> {
  const data = Buffer.from(JSON.stringify({ interface: 2, job, input }));
  const head = Buffer.alloc(4);
  head.writeUInt32LE(data.length);
  const child = Bun.spawn([process.execPath, path.join(HERE, '..', 'adapter.ts')], { env, stdin: 'pipe', stdout: 'pipe' });
  child.stdin.write(Buffer.concat([head, data]));
  child.stdin.flush();
  const answer = JSON.parse(Buffer.from(await new Response(child.stdout).arrayBuffer()).subarray(4).toString());
  child.stdin.end();
  expect(answer).toMatchObject({ ok: true });
  return answer.output;
}

test('a review shows its results as pending comments and never submits', async () => {
  const { id } = await output('review', { pr: PR, instructions: 'Review ' + URL, since_sha: null });
  let review: any;
  for (let n = 0; n < 200; n++) {
    review = (await output('reviews', { pr: PR })).reviews[0];
    if (review.state !== 'running') break;
    await Bun.sleep(100);
  }
  expect(review.state).toBe('done');
  expect(review.findings).toHaveLength(1);
  expect(review.findings[0].comment.result).toBe('added');
  expect(readFileSync(path.join(home, 'prompt.txt'), 'utf8')).toBe('Review ' + URL);
  const github = JSON.parse(readFileSync(path.join(home, 'github.json'), 'utf8'));
  expect(github.comments[0]).toContain(`<!-- pr-review:1 review=${id} finding=f1 match=`);
  expect(github.mutations.flat().join(' ').toLowerCase()).not.toContain('event');
}, 30000);

test('a review is saved in the chosen reviews folder, where the helper reads it', async () => {
  const folder = path.join(home, 'mine');
  mkdirSync(path.join(home, '.config', 'better-code-review'), { recursive: true });
  writeFileSync(path.join(home, '.config', 'better-code-review', 'config.json'), JSON.stringify({ reviews_folder: folder }));
  const { id } = await output('review', { pr: PR, instructions: 'Review ' + URL, since_sha: null });
  for (let n = 0; n < 200 && (await output('reviews', { pr: PR })).reviews[0].state === 'running'; n++) await Bun.sleep(100);
  expect(listReviews({ folder })).toMatchObject([{ id, state: 'done' }]);
}, 30000);

/** The newest Address run, once `ready` says so. */
async function runWhen(ready: (run: any) => boolean): Promise<any> {
  let run: any;
  for (let n = 0; n < 200; n++) {
    run = (await output('addresses', { pr: PR })).runs[0];
    if (ready(run)) break;
    await Bun.sleep(100);
  }
  return run;
}

test('explain gets the instructions and comments, and answers each key', async () => {
  const { results } = await output('explain', { pr: PR, instructions: 'Explain these.', comments: [comment('a')] });
  expect(results).toEqual([{ key: 'a', text: 'The total is replaced, not added to.', error: null }]);
  const prompt = readFileSync(path.join(home, 'prompt.txt'), 'utf8');
  expect(prompt).toStartWith('Explain these.\n\n');
  expect(JSON.parse(prompt.split('\n\n')[1]!)).toEqual({ pr: URL, comments: [comment('a')] });
});

test('address runs once for all the comments and keeps what the agent records', async () => {
  const { id } = await output('address', { pr: PR, instructions: 'Address these.', comments: [comment('a'), comment('b')] });
  const run = await runWhen((r) => r.state !== 'running');
  expect(run).toMatchObject({ id, state: 'done', folder: path.join(home, 'app'), progress: { done: 2, total: 2 } });
  expect(run.results).toEqual([
    { key: 'a', outcome: 'addressed', note: 'Fixed.', reply: null, error: null },
    { key: 'b', outcome: 'not_addressed', note: null, reply: 'It is the price.', error: null },
  ]);
  expect(run.commits).toHaveLength(1);
  expect(run.commits[0]).toMatchObject({ title: 'Add the prices up', url: `https://github.com/acme/app/commit/${run.commits[0].hash}` });
}, 30000);

test('stop ends everything an Address run started', async () => {
  const { id } = await output('address', { pr: PR, instructions: 'hang', comments: [comment('a')] });
  const file = path.join(home, 'pids.json');
  await runWhen(() => existsSync(file));
  const pids: number[] = JSON.parse(readFileSync(file, 'utf8'));
  await output('stop', { pr: PR, id });
  for (const pid of pids) expect(() => process.kill(pid, 0)).toThrow();
  expect((await output('addresses', { pr: PR })).runs[0].state).toBe('stopped');
}, 30000);

test('a killed runner takes claude with it, and the run fails', async () => {
  await output('address', { pr: PR, instructions: 'hang', comments: [comment('a')] });
  const file = path.join(home, 'pids.json');
  await runWhen(() => existsSync(file));
  const pids: number[] = JSON.parse(readFileSync(file, 'utf8'));
  process.kill(Number(Bun.spawnSync(['/bin/ps', '-o', 'ppid=', '-p', String(pids[0])]).stdout.toString()), 'SIGKILL');
  expect((await runWhen((r) => r.state !== 'running')).state).toBe('failed');
  await Bun.sleep(200);
  for (const pid of pids) expect(() => process.kill(pid, 0)).toThrow();
}, 30000);

test('a job ends when claude does, though a program it left holds its output', async () => {
  const { results } = await output('explain', { pr: PR, instructions: 'leave', comments: [comment('a')] });
  process.kill(Number(readFileSync(path.join(home, 'left.pid'), 'utf8')), 'SIGKILL');
  expect(results).toHaveLength(1);
}, 15000);

test('a stopped run is not changed by a late record', async () => {
  const { id } = await output('address', { pr: PR, instructions: 'hang', comments: [comment('a')] });
  await runWhen(() => existsSync(path.join(home, 'pids.json')));
  await output('stop', { pr: PR, id });
  const call = { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'record', arguments: { key: 'a', outcome: 'addressed' } } };
  Bun.spawnSync([process.execPath, path.join(HERE, '..', 'adapter.ts'), 'record', id], { env, stdin: Buffer.from(JSON.stringify(call) + '\n') });
  expect((await output('addresses', { pr: PR })).runs[0].results).toEqual([]);
}, 30000);
