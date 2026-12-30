// Settings, paths, and the two programs the adapter runs: claude and gh.
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { home } from '../../db.ts';
import * as pull from '../../ops/pull.ts';

// Copying this folder to make your own? Change this one word.
export const NAME = 'Claude';
export const VERSION = '0.2.0';
export const PR_URL = /^https:\/\/github\.com\/([A-Za-z0-9-]+)\/([A-Za-z0-9._-]+)\/pull\/([1-9][0-9]*)$/;
export const dataDir = (): string => path.join(home(), '.local', 'share', 'better-code-review', 'claude');

export class Failure extends Error {
  code: string;
  constructor(message: string, code = 'failed') {
    super(message);
    this.code = code;
  }
}

const searchPath = (): string => [...new Set([...pull.searchPath().split(path.delimiter), '/usr/bin', '/bin'])].join(path.delimiter);

export function find(tool: string): string {
  const found = pull.which(tool, searchPath());
  if (!found) throw new Failure(`${tool} was not found. Install it, then install the helper again.`, 'setup');
  return found;
}

const running = new Set<ChildProcess>();

export function killChildren(): void {
  for (const child of running) {
    try {
      if (child.pid && child.exitCode === null) process.kill(-child.pid, 'SIGKILL');
    } catch { /* gone, or in our own group */ }
  }
}

type Ran = { out: string; err: string; code: number | null };

/** Runs a program to its end. Rejects when it cannot start or takes over `seconds`. */
function run(exe: string, args: string[], options: { input?: string; cwd?: string; group?: boolean; seconds?: number }): Promise<Ran> {
  return new Promise((resolve, reject) => {
    const child = spawn(exe, args, {
      cwd: options.cwd, env: { ...process.env, PATH: searchPath() }, detached: options.group ?? false,
      stdio: [options.input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'],
    });
    running.add(child);
    const out: Buffer[] = [], err: Buffer[] = [];
    const late = options.seconds
      ? setTimeout(() => { child.kill('SIGKILL'); reject(new Error('timed out')); }, options.seconds * 1000)
      : undefined;
    child.stdout!.on('data', (d) => out.push(d));
    child.stderr!.on('data', (d) => err.push(d));
    child.on('error', (e) => { clearTimeout(late); running.delete(child); reject(e); });
    child.on('close', (code) => {
      clearTimeout(late);
      running.delete(child);
      resolve({ out: Buffer.concat(out).toString('utf8'), err: Buffer.concat(err).toString('utf8'), code });
    });
    child.stdin?.on('error', () => {});      // it may end without reading all of it
    child.stdin?.end(options.input);
  });
}

export async function gh(args: string[], stdin?: string, timeout = 60): Promise<string> {
  const exe = find('gh');
  let ran: Ran;
  try {
    ran = await run(exe, args, { input: stdin, seconds: timeout });
  } catch {
    throw new Failure('GitHub did not answer. Try again.');
  }
  if (ran.code !== 0) {
    if (ran.err.includes('auth login')) throw new Failure('GitHub is signed out. Run gh auth login in a terminal.', 'setup');
    throw new Failure(('GitHub said: ' + (ran.err.trim().split(/\r?\n/)[0] || 'gh failed')).slice(0, 200));
  }
  // a lone CR stays: reading it as a new line would hide code from the parsed diff
  return ran.out.replaceAll('\r\n', '\n');
}

/** One run of Claude, set up as you set it up, answering in the schema. */
export async function ask(prompt: string, schema: object, extra: string[] = [], group = true): Promise<Record<string, any>> {
  mkdirSync(dataDir(), { recursive: true });
  const exe = find('claude');
  const args = ['-p', '--no-session-persistence', '--output-format', 'stream-json', '--verbose',
    '--json-schema', JSON.stringify(schema), ...extra];
  let ran: Ran;
  try {
    ran = await run(exe, args, { input: prompt, cwd: dataDir(), group });
  } catch {
    throw new Failure('Claude could not be started. Install the helper again.', 'setup');
  }
  let result: Record<string, any> = {};
  for (const line of ran.out.split('\n')) {
    try {
      const event = JSON.parse(line);
      if (event?.type === 'result') result = event;
    } catch { /* not an event */ }
  }
  const value = result.structured_output;
  if (result.is_error || typeof value !== 'object' || value === null || Array.isArray(value)) throw claudeFailure(result, ran.err);
  return value;
}

function claudeFailure(result: Record<string, any>, err: string): Failure {
  const said = String(result.result || err || '');
  if (/\/login|not logged in|authentication/i.test(said)) return new Failure('Claude is signed out. Run claude in a terminal and type /login.', 'setup');
  if (/usage limit|limit reached|hit your .*limit/i.test(said)) return new Failure('Your Claude usage limit is reached. Try again later.');
  return new Failure('Claude could not finish. Try again.');
}
