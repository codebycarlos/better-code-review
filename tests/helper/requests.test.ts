// The requests that write: reply_pending, revert, set_reviews_folder and delete_data. A temporary home, a stand-in for gh.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { close } from '../../helper/db.ts';
import * as local from '../../helper/ops/local.ts';
import * as replies from '../../helper/ops/replies.ts';
import * as revert from '../../helper/ops/revert.ts';
import * as store from '../../helper/ops/store.ts';

const PR = { owner: 'acme', repo: 'widgets', pr: 7 };
let temp: string, before: NodeJS.ProcessEnv;

beforeEach(() => {
  before = { ...process.env };
  temp = mkdtempSync(path.join(tmpdir(), 'bcr-requests-'));
  mkdirSync(path.join(temp, 'bin'));
  Object.assign(process.env, { HOME: temp, PATH: `${temp}/bin:${process.env.PATH}`, GIT_CONFIG_NOSYSTEM: '1' });
});

afterEach(() => {
  close();
  process.env = before;
  rmSync(temp, { recursive: true, force: true });
});

/** A gh that answers by what the request names, and keeps each call. */
function fakeGh(answers: Record<string, unknown>): () => string[] {
  const calls = path.join(temp, 'calls');
  writeFileSync(path.join(temp, 'bin', 'gh'), `#!${process.execPath}
const { appendFileSync } = require('node:fs');
const text = process.argv.slice(2).join(' ').replaceAll('\\n', ' ');
appendFileSync(${JSON.stringify(calls)}, text + '\\n');
const hit = Object.entries(${JSON.stringify(answers)}).find(([name]) => text.includes(name));
if (!hit) process.exit(1);
console.log(JSON.stringify(hit[1]));
`);
  chmodSync(path.join(temp, 'bin', 'gh'), 0o755);
  return () => readFileSync(calls, 'utf8').split('\n').filter(Boolean);
}

const threads = (review: string[]) => ({ data: { repository: { pullRequest: {
  id: 'PR_1', reviews: { nodes: review.map((id) => ({ id })) }, reviewThreads: { pageInfo: { hasNextPage: false }, nodes: [
    { id: 'T_1', comments: { nodes: [{ databaseId: 11, pullRequestReview: { state: 'COMMENTED' } }] }, tail: { nodes: [] } }] },
} } } });
const pending = () => replies.OPS.reply_pending!({ ...PR, caller: 'github', comment_id: 11, text: 'Done' });

test('reply_pending sends the reply only with the id of a pending review', () => {
  const calls = fakeGh({ addPullRequestReviewThreadReply: { data: { addPullRequestReviewThreadReply: { comment: { id: 'C_2', databaseId: 12 } } } },
    'addPullRequestReview(': { data: { addPullRequestReview: { pullRequestReview: { id: 'R_new' } } } }, reviewThreads: threads([]) });
  expect(pending()).toMatchObject({ added: true, node_id: 'C_2' });
  expect(calls().filter((c) => c.includes('addPullRequestReviewThreadReply'))[0]).toContain('review=R_new');
});

test('reply_pending sends nothing when no review could be started', () => {
  const calls = fakeGh({ 'addPullRequestReview(': { data: {} }, reviewThreads: threads([]) });
  expect(pending()).toMatchObject({ added: false });
  expect(calls().some((c) => c.includes('addPullRequestReviewThreadReply'))).toBe(false);
});

/** A clone on the pull request's branch with two commits, whose remote is a folder that stands for GitHub. */
function clone() {
  const folder = path.join(temp, 'work'), remote = path.join(temp, 'remote.git');
  const git = (...args: string[]) => {
    const ran = spawnSync('git', ['-C', folder, ...args], { encoding: 'utf8' });
    if (ran.status) throw new Error(ran.stderr);
    return ran.stdout.trim();
  };
  const commit = (text: string) => {
    writeFileSync(path.join(folder, 'a.txt'), text + '\n');
    git('add', 'a.txt');
    git('commit', '-qm', text);
    return git('rev-parse', 'HEAD');
  };
  spawnSync('git', ['init', '-q', '--bare', remote]);
  spawnSync('git', ['init', '-q', '-b', 'topic', folder]);
  git('config', 'user.name', 'T');
  git('config', 'user.email', 't@example.com');
  // stands in for ssh, so that the address stays GitHub's and nothing leaves this computer
  const ssh = path.join(temp, 'ssh');
  writeFileSync(ssh, `#!/bin/sh\nfor last; do :; done\nexec \${last%% *} '${remote}'\n`, { mode: 0o755 });
  git('config', 'core.sshCommand', ssh);
  git('remote', 'add', 'origin', 'git@github.com:acme/widgets.git');
  commit('one');
  const two = commit('two');
  git('push', '-qu', 'origin', 'topic');
  fakeGh({ 'pr view': { headRefName: 'topic', headRepository: { name: 'widgets' }, headRepositoryOwner: { login: 'acme' } } });
  const run = (...commits: string[]) => revert.OPS.revert!({ ...PR, caller: 'github', folder, commits });
  return { folder, remote, git, commit, two, run };
}

test('revert makes a new commit and pushes it', () => {
  const { git, two, run } = clone();
  expect(run(two)).toMatchObject({ reverted: true, commits: [{ title: 'Revert "two"' }] });
  expect(git('rev-parse', 'origin/topic')).toBe(git('rev-parse', 'HEAD'));
});

test('a revert with a conflict is aborted', () => {
  const { git, commit, two, run } = clone();
  const head = commit('three');
  expect(run(two)).toMatchObject({ reverted: false, message: "Couldn't revert. The commits are still there." });
  expect([git('rev-parse', 'HEAD'), git('status', '--porcelain')]).toEqual([head, '']);
});

test('a revert that cannot be pushed is taken back', () => {
  const { remote, git, two, run } = clone();
  writeFileSync(path.join(remote, 'hooks', 'pre-receive'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
  expect(run(two)).toMatchObject({ reverted: false });
  expect(git('rev-parse', 'HEAD')).toBe(two);
});

test('revert leaves alone what you have under way', () => {
  const { folder, git, two, run } = clone();
  mkdirSync(path.join(folder, '.git', 'sequencer'));
  expect(run(two)).toMatchObject({ reverted: false, details: expect.stringContaining('in progress') });
  expect([git('rev-parse', 'HEAD'), existsSync(path.join(folder, '.git', 'sequencer'))]).toEqual([two, true]);
});

test('revert does not publish commits of yours', () => {
  const { git, commit, two, run } = clone();
  const head = commit('not pushed');
  expect(run(two)).toMatchObject({ reverted: false, details: expect.stringContaining('not on GitHub') });
  expect([git('rev-parse', 'HEAD'), git('rev-parse', 'origin/topic')]).toEqual([head, two]);
});

test('revert refuses staged changes, which a failed revert would wipe', () => {
  const { folder, git, commit, two, run } = clone();
  commit('three');
  git('push', '-q');
  writeFileSync(path.join(folder, 'b.txt'), 'mine\n');
  git('add', 'b.txt');
  expect(run(two)).toMatchObject({ reverted: false, details: expect.stringContaining('staged') });
  expect(git('status', '--porcelain')).toBe('A  b.txt');
});

test("revert takes the run's own commit that was never pushed", () => {
  const { git, commit, run } = clone();
  const fix = commit('fix');
  expect(run(fix)).toMatchObject({ reverted: true });
  expect(git('rev-parse', 'origin/topic')).toBe(git('rev-parse', 'HEAD'));
});

test('revert refuses a push address of another repository', () => {
  const { git, two, run } = clone();
  git('config', '--add', 'remote.origin.pushurl', 'git@github.com:acme/widgets.git');
  git('config', '--add', 'remote.origin.pushurl', 'git@github.com:acme/other.git');
  expect(run(two)).toMatchObject({ reverted: false });
  expect(git('rev-parse', 'HEAD')).toBe(two);
});

const fromPreferences = (op: string, more: object = {}) => local.OPS[op]!({ caller: 'extension', ...more });

test('set_reviews_folder keeps the old folder when the new one cannot be used', () => {
  writeFileSync(path.join(temp, 'file'), '');
  expect(fromPreferences('set_reviews_folder', { folder: '~/mine' })).toMatchObject({ saved: true });
  expect(fromPreferences('set_reviews_folder', { folder: '~/file' })).toMatchObject({ saved: false });
  expect(store.reviewsFolder()).toBe(path.join(temp, 'mine'));
});

test('delete_data deletes nothing inside your reviews folder, wherever it is', () => {
  // inside our folders, and around them
  for (const own of [path.join(store.stateFolder(), 'mine'), path.join(temp, '.local')]) {
    mkdirSync(path.join(own, 'state'), { recursive: true });
    writeFileSync(path.join(own, 'state', 'a.json'), '{}');
    store.setReviewsFolder(own);
    store.writeLog('line');
    fromPreferences('delete_data');
    expect(existsSync(path.join(own, 'state', 'a.json'))).toBe(true);
    // what is beside it still goes
    if (own.startsWith(store.stateFolder())) expect(existsSync(store.logFile())).toBe(false);
  }
});

test('delete_data clears the default reviews folder and never one of your own', () => {
  const put = (folder: string) => {
    mkdirSync(folder, { recursive: true });
    writeFileSync(path.join(folder, 'a.json'), '{}');
    return path.join(folder, 'a.json');
  };
  const usual = put(store.defaultReviewsFolder());
  expect(fromPreferences('delete_data')).toEqual({ deleted: true, message: 'Deleted.' });
  expect(existsSync(usual)).toBe(false);
  // also inside a folder that is otherwise removed
  for (const own of [path.join(temp, 'mine'), path.join(store.stateFolder(), 'mine')]) {
    const file = put(own);
    store.setReviewsFolder(own);
    expect(fromPreferences('delete_data').message).toContain(own);
    expect(existsSync(file)).toBe(true);
  }
});
