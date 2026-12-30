// Settings, paths, and the two programs the adapter runs: claude and gh.
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { home } from '../../db.ts';
import * as pull from '../../ops/pull.ts';
import * as processes from './processes.ts';

// Copying this folder to make your own? Change this one word.
export const NAME = 'Claude';
export const VERSION = '0.3.0';
export const PR_URL = /^https:\/\/github\.com\/([A-Za-z0-9-]+)\/([A-Za-z0-9._-]+)\/pull\/([1-9][0-9]*)$/;
export const dataDir = (): string => path.join(home(), '.local', 'share', 'better-code-review', 'claude');

export class Failure extends Error {
  code: string;
  details: string | null;
  constructor(message: string, code = 'failed', details: string | null = null) {
    super(message);
    this.code = code;
    this.details = details;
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
    if (child.pid && child.exitCode === null) processes.kill(child.pid);
  }
}

type Ran = { out: string; err: string; code: number | null };

/** Runs a program to its end. Rejects when it cannot start, or takes over `seconds` where given. */
function run(exe: string, args: string[], options: { input?: string; cwd?: string; group?: boolean; seconds?: number; started?: (pid: number) => void }): Promise<Ran> {
  return new Promise((resolve, reject) => {
    const child = spawn(exe, args, {
      cwd: options.cwd, env: { ...process.env, PATH: searchPath() }, detached: options.group ?? false,
      stdio: [options.input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'],
    });
    running.add(child);
    if (child.pid) options.started?.(child.pid);
    const out: Buffer[] = [], err: Buffer[] = [];
    const late = options.seconds
      ? setTimeout(() => { child.kill('SIGKILL'); reject(new Error('timed out')); }, options.seconds * 1000)
      : undefined;
    child.stdout!.on('data', (d) => out.push(d));
    child.stderr!.on('data', (d) => err.push(d));
    child.on('error', (e) => { clearTimeout(late); running.delete(child); reject(e); });
    let drain: ReturnType<typeof setTimeout> | undefined;
    const done = (code: number | null) => {
      clearTimeout(late);
      clearTimeout(drain);
      running.delete(child);
      child.stdout!.destroy();
      child.stderr!.destroy();
      resolve({ out: Buffer.concat(out).toString('utf8'), err: Buffer.concat(err).toString('utf8'), code });
    };
    // a program it left behind can hold its output open: take what arrives just after it exits, and no more
    child.on('exit', (code) => { drain = setTimeout(done, 500, code); });
    child.on('close', done);
    child.stdin?.on('error', () => {});      // it may end without reading all of it
    child.stdin?.end(options.input);
  });
}

/** git in a folder the agent named. */
export async function git(folder: string, args: string[]): Promise<string> {
  const ran = await run(find('git'), ['-C', folder, ...args], {});
  if (ran.code !== 0) throw new Failure('git could not read that commit.');
  return ran.out;
}

export async function gh(args: string[], stdin?: string, seconds?: number): Promise<string> {
  const exe = find('gh');
  let ran: Ran;
  try {
    ran = await run(exe, args, { input: stdin, seconds });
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

type Ask = { schema?: object; extra?: string[]; group?: boolean; started?: (pid: number) => void };

/**
 * One run of Claude, set up as you set it up, in auto permission mode. Resolves to its result event, with the structured
 * answer when a schema is given.
 */
export async function ask(prompt: string, { schema, extra = [], group = true, started }: Ask = {}): Promise<Record<string, any>> {
  mkdirSync(dataDir(), { recursive: true });
  const exe = find('claude');
  const args = ['-p', '--permission-mode', 'auto', '--no-session-persistence', '--output-format', 'stream-json', '--verbose',
    ...(schema ? ['--json-schema', JSON.stringify(schema)] : []), ...extra];
  let ran: Ran;
  try {
    ran = await run(exe, args, { input: prompt, cwd: dataDir(), group, started });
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
  const unread = schema ? typeof value !== 'object' || value === null || Array.isArray(value) : result.type !== 'result';
  if (result.is_error || unread) throw claudeFailure(result, ran.err);
  return result;
}

/** What Claude was not allowed to do, when auto permission mode refused something, else null. */
export function refused(result: Record<string, any>): Failure | null {
  const denied: any[] = Array.isArray(result.permission_denials) ? result.permission_denials : [];
  if (!denied.length) return null;
  const details = denied.map((d) => `${d?.tool_name}: ${JSON.stringify(d?.tool_input ?? {})}`).join('\n').slice(0, 20000);
  return new Failure('Claude was refused permission to run a command. Allow it in your Claude settings, then try again.', 'failed', details);
}

function claudeFailure(result: Record<string, any>, err: string): Failure {
  const said = String(result.result || err || '');
  if (/\/login|not logged in|authentication/i.test(said)) return new Failure('Claude is signed out. Run claude in a terminal and type /login.', 'setup');
  if (/usage limit|limit reached|hit your .*limit/i.test(said)) return new Failure('Your Claude usage limit is reached. Try again later.');
  return refused(result) ?? new Failure('Claude could not finish. Try again.', 'failed', said.slice(0, 20000) || null);
}
