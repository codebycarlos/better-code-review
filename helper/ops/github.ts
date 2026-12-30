// The request that tells the review row who `gh` is signed in as and what state the pull request is in: github_info.
//
// Reads two things with gh and nothing else: the signed-in login (`gh api user`) and the pull request's state, author and
// head commit (`gh pr view`). It starts nothing, writes nothing and calls no model. A gh that is missing, signed out or
// offline is a normal reply with `unavailable` set (the row then says nothing about the state), never an error.
//
//     login        the login gh is signed in as, or ""
//     state        OPEN, MERGED or CLOSED, or "" when it could not be read
//     author       the pull request author's login, or ""
//     head         the head commit sha, or ""
//     own          true when the author is the signed-in user
//     unavailable  why gh could not be read, or ""
//
// Who may call it (CALLERS): a GitHub tab (`caller` "github") and the extension's own pages (`caller` "extension").
// github_signed_in, for the side panel only, says whether gh holds a sign-in at all.
import { spawnSync } from 'node:child_process';
import { HostError, SHA } from './index.ts';
import * as pull from './pull.ts';

const CALLERS = { github_info: ['github', 'extension'], github_signed_in: ['extension'] };
const LOGIN = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}(\[bot\])?$/;
const STATES = ['OPEN', 'MERGED', 'CLOSED'];
const TIMEOUT = 20;

function allowed(msg: Msg, op: keyof typeof CALLERS): void {
  if (!CALLERS[op].includes(msg?.caller as string)) throw new HostError('not-allowed', `${op} is not open to this caller.`);
}

/** [stdout, first line of stderr, exit code]. Throws when gh cannot start or does not answer. timeout is in seconds. */
export function run(args: string[], stdin?: string, timeout = TIMEOUT): [string, string, number] {
  const search = pull.searchPath();
  const exe = pull.which('gh', search);
  if (!exe) throw new Error('gh is not installed');
  const done = spawnSync(exe, args, {
    input: stdin, stdio: [stdin === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'], timeout: timeout * 1000,
    maxBuffer: 256 * 1024 * 1024, env: { ...process.env, PATH: search },
  });
  if (done.error || done.status === null) {
    throw new Error('gh did not answer: ' + ((done.error as NodeJS.ErrnoException | undefined)?.code ?? done.signal));
  }
  const line = done.stderr.toString('utf8').trim().split(/\r?\n/)[0]!;
  // a lone CR stays: reading it as a new line would hide code in a diff
  return [done.stdout.toString('utf8').replaceAll('\r\n', '\n'), line.slice(0, 200), done.status];
}

/** The text gh prints, or throws an Error with one line saying why not. */
export function gh(args: string[], stdin?: string, timeout = TIMEOUT): string {
  const [out, line, code] = run(args, stdin, timeout);
  if (code !== 0) throw new Error(line || 'gh failed');
  return out;
}

export function cleanLogin(value: unknown): string {
  const text = typeof value === 'string' ? value.trim() : '';
  return LOGIN.test(text) ? text : '';
}

function githubInfo(msg: Msg): Record<string, unknown> {
  allowed(msg, 'github_info');
  const [owner, repo, pr] = pull.target(msg);
  const out = { login: '', state: '', author: '', head: '', own: false, unavailable: '' };
  let data: any;
  try {
    out.login = cleanLogin(gh(['api', 'user', '--jq', '.login']));
    data = JSON.parse(gh(['pr', 'view', String(pr), '--repo', `${owner}/${repo}`, '--json', 'state,author,headRefOid']));
  } catch (err) {
    out.unavailable = (err as Error).message.slice(0, 200);
    return out;
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    out.unavailable = 'gh gave no readable answer';
    return out;
  }
  const state = String(data.state || '').toUpperCase();
  const head = String(data.headRefOid || '');
  out.state = STATES.includes(state) ? state : '';
  out.author = cleanLogin(data.author?.login);
  out.head = SHA.test(head) ? head : '';
  out.own = Boolean(out.login) && out.login.toLowerCase() === out.author.toLowerCase();
  return out;
}

/** Whether gh holds a sign-in for github.com. Reads only gh's own files, so it answers with no network. The token is not kept. */
function githubSignedIn(msg: Msg): Record<string, unknown> {
  allowed(msg, 'github_signed_in');
  try {
    gh(['auth', 'token', '--hostname', 'github.com']);
  } catch (err) {
    const said = (err as Error).message.toLowerCase();
    return { signed_in: !said.includes('no oauth token') && !said.includes('not logged') };
  }
  return { signed_in: true };
}

export const OPS: Ops = { github_info: githubInfo, github_signed_in: githubSignedIn };
