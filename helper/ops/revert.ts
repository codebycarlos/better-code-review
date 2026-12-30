// Takes back the commits of an Address run with plain git.
//
//     revert {owner, repo, pr, folder, commits}
//         reverted true    commits[] {hash, title, description, url}: the new commits, newest first, already pushed
//         reverted false   message, and details with what git said. The commits are still there
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { urlOf } from './checkouts.ts';
import * as github from './github.ts';
import { HostError } from './index.ts';
import * as pull from './pull.ts';

const CALLERS = ['github', 'extension'];
const HASH = /^[0-9a-f]{7,40}$/;
const FAILED = "Couldn't revert. The commits are still there.";

function git(folder: string, args: string[]): { ok: boolean; out: string; err: string } {
  const ran = spawnSync('git', ['-C', folder, ...args], {
    encoding: 'utf8', timeout: 120_000, env: { ...process.env, PATH: pull.searchPath(), GIT_TERMINAL_PROMPT: '0' },
  });
  return { ok: ran.status === 0, out: (ran.stdout || '').trim(), err: (ran.stderr || ran.error?.message || '').trim() };
}

const UNDER_WAY = ['sequencer', 'REVERT_HEAD', 'CHERRY_PICK_HEAD', 'MERGE_HEAD', 'rebase-merge', 'rebase-apply'];

/** The remote the pull request's branch in this folder pushes to, and where that really goes, or null when the folder is not
 *  on that branch or any of those addresses is not its repository. */
function remoteOf(folder: string, slug: string, pr: number): [remote: string, branch: string, urls: string[]] | null {
  const head = JSON.parse(github.gh(['pr', 'view', String(pr), '-R', slug, '--json', 'headRefName,headRepository,headRepositoryOwner']));
  const branch = git(folder, ['symbolic-ref', '--short', 'HEAD']).out;
  if (!branch || branch !== head.headRefName) return null;
  const remote = git(folder, ['config', `branch.${branch}.remote`]).out;
  // what git would really push to: pushurl and pushInsteadOf change it
  const urls = remote ? git(folder, ['remote', 'get-url', '--push', '--all', remote]).out.split('\n').filter(Boolean) : [];
  const theirs = urlOf(`${head.headRepositoryOwner.login}/${head.headRepository.name}`);
  return urls.length && urls.every((url) => theirs.test(url)) ? [remote, branch, urls] : null;
}

function revert(msg: Msg): Record<string, unknown> {
  if (!CALLERS.includes(msg?.caller as string)) throw new HostError('not-allowed', 'revert is not open to this caller.');
  const [owner, repo, pr] = pull.target(msg);
  const { folder, commits } = msg;
  if (typeof folder !== 'string' || !path.isAbsolute(folder) || !Array.isArray(commits) || !commits.length || commits.length > 100
    || !commits.every((c) => typeof c === 'string' && HASH.test(c))) {
    throw new HostError('bad-message', 'folder and commits are needed');
  }
  const failed = (details: string, message = FAILED) => ({ reverted: false, message, details: details.slice(0, 2000) });
  const moved = `Couldn't revert: ${folder} is no longer on this branch.`;
  let at: ReturnType<typeof remoteOf>;
  try {
    at = remoteOf(folder, `${owner}/${repo}`, pr);
  } catch (err) {
    return failed((err as Error).message);
  }
  if (!at) return failed('', moved);
  const full = commits.map((c) => git(folder, ['rev-parse', '--verify', `${c}^{commit}`]).out);
  // newest first
  const ours = git(folder, ['rev-list', '--topo-order', 'HEAD']).out.split('\n').filter((hash) => full.includes(hash));
  if (ours.length !== new Set(full).size) return failed('', moved);
  // anything of yours that is under way must not be aborted below
  if (UNDER_WAY.some((name) => existsSync(path.resolve(folder, git(folder, ['rev-parse', '--git-path', name]).out)))) {
    return failed('A revert, cherry-pick, merge or rebase is in progress in this folder.');
  }
  // a failed revert is aborted, which would take staged work with it
  if (!git(folder, ['diff', '--cached', '--quiet']).ok) return failed('You have staged changes. Commit or stash them first.');
  // the push below must publish only the reverts and the run's own commits
  for (const url of at[2]) {
    const fetched = git(folder, ['fetch', '-q', url, `refs/heads/${at[1]}`]);
    if (!fetched.ok) return failed(fetched.err);
    // the run's own commits may be unpushed: it was stopped before its push
    const unpushed = git(folder, ['rev-list', 'FETCH_HEAD..HEAD']).out.split('\n').filter(Boolean);
    if (unpushed.some((commit) => !full.includes(commit))) {
      return failed('This branch has commits that are not on GitHub. Push them first.');
    }
  }
  const before = git(folder, ['rev-parse', 'HEAD']).out;
  const done = git(folder, ['revert', '--no-edit', ...ours]);
  if (!done.ok) {
    git(folder, ['revert', '--abort']);
    return failed(done.err || done.out);
  }
  const made = git(folder, ['log', '--format=%H%x00%s%x00%b%x01', `${before}..HEAD`]).out;
  const pushed = git(folder, ['push', at[0], `HEAD:${at[1]}`]);
  if (!pushed.ok) {
    git(folder, ['reset', '--keep', before]);
    return failed(pushed.err);
  }
  return {
    reverted: true,
    commits: made.split('\x01').map((one) => one.trim()).filter(Boolean).map((one) => {
      const [hash, title, description = ''] = one.split('\0');
      return { hash, title, description: description.trim() || null, url: `https://github.com/${owner}/${repo}/commit/${hash}` };
    }),
  };
}

export const OPS: Ops = { revert };
