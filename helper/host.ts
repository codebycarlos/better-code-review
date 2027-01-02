// The helper the Chrome extension talks to, started by Chrome through native messaging.
//
// Chrome sends length-prefixed JSON on stdin and reads length-prefixed JSON from stdout. The helper reads saved reviews and
// never returns pr.diff. The requests are in extension/CONTRACT.md; each module of ops/ holds the requests of one job, and
// OPS below collects them.
//
// A request for your agent (interface/INTERFACE.md) is passed to an adapter program: the built-in one for Claude, or your own
// in ~/.local/share/better-code-review/adapters/<name>/adapter.
import { spawn } from 'node:child_process';
import path from 'node:path';
import manifest from '../extension/manifest.json' with { type: 'json' };
import { home } from './db.ts';
import * as checklist from './ops/checklist.ts';
import * as checkouts from './ops/checkouts.ts';
import * as checks from './ops/checks.ts';
import * as comments from './ops/comments.ts';
import * as files from './ops/files.ts';
import * as github from './ops/github.ts';
import { HostError, PROTOCOL } from './ops/index.ts';
import * as local from './ops/local.ts';
import * as pull from './ops/pull.ts';
import * as replies from './ops/replies.ts';
import * as reviews from './ops/reviews.ts';
import * as revert from './ops/revert.ts';
import * as shared from './ops/shared.ts';
import * as since from './ops/since.ts';
import * as status from './ops/status.ts';
import * as store from './ops/store.ts';
import * as threads from './ops/threads.ts';

const MAX_REPLY = 1000 * 1000;                  // Chrome refuses a reply over 1 MB
const MAX_AI_REQUEST = 16 * 1000 * 1000;        // what goes to an adapter may be far larger than the helper's own requests
const BUILT_IN = ['claude'];
const TOOLS = ['gh'];
const ADAPTER_NAME = /^[a-z0-9_]{1,40}$/;

/** The command that runs this helper again with a subcommand. Compiled, the program is the helper; else Bun needs the entry file. */
export const self = (...args: string[]): string[] =>
  import.meta.dirname.startsWith('/$bunfs')
    ? [process.execPath, ...args]
    : [process.execPath, path.join(import.meta.dirname, 'main.ts'), ...args];

/** What to do when the extension and this helper speak different contracts. */
function mismatchDetail(sent: unknown): string {
  if (Number.isInteger(sent) && (sent as number) < PROTOCOL) {
    return 'Your helper is newer than this extension. Restart Chrome to update the extension, then reload this page.';
  }
  return 'This needs a newer helper. To update it, open Preferences, then Helper.';
}

/** Which contract and extension version this helper belongs to, and which tools it finds on its PATH. */
function hello(): Record<string, unknown> {
  const version = manifest.version;
  return {
    protocol: PROTOCOL, host_version: version, extension_version: version,
    tools: Object.fromEntries(TOOLS.map((name) => [name, Boolean(pull.which(name))])),
    ais: checklist.ais(),
    shared: [...shared.FIELDS, 'reply'],     // 'reply' is a status, not a field: an older helper refuses it
    ...local.folders(),
  };
}

/** hello, and the OPS of every module in ops/. Listed by hand: a compiled program has no folder to read. */
function collectOps(): Ops {
  const found: Ops = { hello };
  for (const module of [checkouts, checks, comments, files, github, local, replies, reviews, revert, shared, since, status, threads]) {
    for (const [name, handler] of Object.entries(module.OPS)) {
      if (Object.hasOwn(found, name)) throw new Error(`request ${name} is defined twice`);
      found[name] = handler;
    }
  }
  return found;
}

const isObject = (value: unknown): value is Msg => typeof value === 'object' && value !== null && !Array.isArray(value);

const NAMED = /^[a-z_.]{1,40}$/i;
const PR_NAMED = /^(https:\/\/github\.com\/)?[\w.-]+\/[\w.-]+(#|\/pull\/)\d+$/;

/** One line of the log: version, request or job, pull request, duration and how it went. Only names that match a pattern go
 *  in, so no words of a comment, prompt or file can. */
function record(msg: unknown, started: number, outcome: string): void {
  const given: any = isObject(msg) ? msg : {};
  const name = String(given.op ?? given.job ?? '');
  if (name === 'delete_data') return;      // it removes the log
  if (name === 'log' && outcome === 'ok') return;
  const about = given.input?.pr;
  const pr = String(given.owner ? `${given.owner}/${given.repo}#${given.pr}` : about?.url ?? about ?? '');
  store.writeLog(`${manifest.version} ${NAMED.test(name) ? name : '-'} ${PR_NAMED.test(pr) ? pr : '-'} ${Date.now() - started}ms ${outcome}`);
}

/** Where a bug happened, without its message, which can quote what was being read. */
function trace(err: unknown): void {
  const { name, stack } = err as Error;
  store.writeLog([name, ...String(stack).split('\n').filter((line) => line.startsWith('    at '))].join('\n'));
}

/** One reply for one request. Never throws: a failure becomes {ok: false, state, detail}. */
function answer(ops: Ops, msg: unknown): Record<string, unknown> {
  const base = { v: PROTOCOL };
  try {
    if (!isObject(msg) || msg.v !== PROTOCOL) {
      return { ...base, ok: false, state: 'protocol', detail: mismatchDetail(isObject(msg) ? msg.v : null) };
    }
    const op = msg.op;
    if (typeof op !== 'string' || !Object.hasOwn(ops, op)) return { ...base, ok: false, state: 'bad-op', detail: String(op).slice(0, 40) };
    return { ...base, ok: true, ...ops[op]!(msg) };
  } catch (err) {
    if (err instanceof HostError) return { ...base, ok: false, state: err.state, detail: err.detail.slice(0, 200) };
    // a bug in the helper must reach the extension as one line, not as a dead process
    trace(err);
    const { name, message } = err as Error;
    return { ...base, ok: false, state: 'host-error', detail: `${name}: ${message}`.slice(0, 200) };
  }
}

const END = Symbol('the input ended or a message was cut short');
const BAD = Symbol('a body that is not JSON');       // JSON null and the text "bad" are real messages, answered as bad ones
const TOO_BIG = Symbol('over the size limit');      // the body of a header that claims too much is never read

type Read = (size: number) => Promise<Buffer>;

/** Reads exactly size bytes, or what there was before the input ended. */
function reader(stream: AsyncIterable<Buffer>): Read {
  const chunks = stream[Symbol.asyncIterator]();
  let held: Buffer = Buffer.alloc(0);
  return async (size) => {
    const parts = [held];
    let length = held.length;
    while (length < size) {
      const { value, done } = await chunks.next();
      if (done) break;
      parts.push(value);
      length += value.length;
    }
    const all = Buffer.concat(parts);
    held = all.subarray(size);
    return all.subarray(0, size);
  };
}

/** The next request, END, BAD or TOO_BIG. Only a request for an adapter may be over MAX_REPLY. */
async function readMessage(read: Read): Promise<unknown> {
  const head = await read(4);
  if (head.length < 4) return END;
  const size = head.readUInt32LE();
  if (size > MAX_AI_REQUEST) return TOO_BIG;
  const body = await read(size);
  if (body.length < size) return size > MAX_REPLY ? TOO_BIG : END;
  try {
    const msg: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(body));
    return size > MAX_REPLY && !(isObject(msg) && 'interface' in msg) ? TOO_BIG : msg;
  } catch {
    return BAD;
  }
}

function frame(data: Buffer): Buffer {
  const head = Buffer.alloc(4);
  head.writeUInt32LE(data.length);
  return Buffer.concat([head, data]);
}

/** Resolves from the write callback, so an exit after it cuts nothing off. */
function send(reply: unknown): Promise<void> {
  let data = Buffer.from(JSON.stringify(reply));
  if (data.length >= MAX_REPLY) {
    data = Buffer.from(JSON.stringify({ v: PROTOCOL, ok: false, state: 'host-error', detail: 'The reply was over 1 MB.' }));
  }
  return new Promise((done) => { process.stdout.write(frame(data), () => done()); });
}

/** The command for the adapter of this name, or null. */
function adapter(name: unknown): string[] | null {
  if (typeof name !== 'string' || !ADAPTER_NAME.test(name)) return null;
  if (BUILT_IN.includes(name)) return self('adapter', name);
  const own = path.join(home(), '.local', 'share', 'better-code-review', 'adapters', name, 'adapter');
  return pull.runnable(own) ? [own] : null;
}

const failed = (code: string, message: string) => ({ ok: false, error: { code, message }, interface: 2 });

/** Hands one agent request to its adapter and passes the answer back. Closing our input closes the adapter's, which cancels. */
async function relay(msg: Msg, read: Read): Promise<void> {
  const { ai: name, ...request } = msg;
  const command = adapter(name);
  const started = Date.now();
  if (!command) {
    record(msg, started, 'error missing');
    const own = typeof name === 'string' && ADAPTER_NAME.test(name)
      ? ` If you are adding your own, its program goes at ~/.local/share/better-code-review/adapters/${name}/adapter.` : '';
    return send(failed('missing', 'That agent is not set up on this computer. Open Preferences, then Your agent adapter, to choose another.' + own));
  }
  let reply: any;
  try {
    const child = spawn(command[0]!, command.slice(1), { stdio: ['pipe', 'pipe', 'inherit'], detached: true });
    child.on('error', () => { /* its output ends, which is answered below */ });
    child.stdin.on('error', () => { /* it closed its input */ });
    const stop = (how: NodeJS.Signals): void => {
      try {
        if (child.pid) process.kill(-child.pid, how);
      } catch { /* gone */ }
    };
    process.on('SIGTERM', () => stop('SIGTERM'));
    child.stdin.write(frame(Buffer.from(JSON.stringify(request))));
    void (async () => {
      while ((await read(1)).length);
      child.stdin.end();
      // Chrome kills us about 2 seconds after closing our input, so an adapter that ignores it is stopped first
      setTimeout(() => {
        stop('SIGTERM');
        setTimeout(() => stop('SIGKILL'), 500);
      }, 1000);
    })();
    const output = reader(child.stdout);
    const head = await output(4);
    const size = head.readUInt32LE();
    reply = JSON.parse((await output(size)).toString('utf8'));
  } catch (err) {
    trace(err);
    reply = failed('failed', 'Your agent did not answer. Try again.');
  }
  // not the details: they can hold code
  record(msg, started, reply?.ok === false ? `error ${`${reply.error?.code}: ${reply.error?.message}`.slice(0, 2000)}` : 'ok');
  await send(reply);
}

/** Answers requests until the input ends. Resolves to the exit code, after every reply is written. */
export async function serve(): Promise<number> {
  process.umask(0o077);
  const ops = collectOps();
  const read = reader(process.stdin);
  for (;;) {
    const msg = await readMessage(read);
    if (msg === END) return 0;
    if (msg === TOO_BIG) {      // the rest of the stream cannot be told apart from the body, so say so once and stop
      await send({ v: PROTOCOL, ok: false, state: 'bad-message', detail: 'The message is over 1 MB.' });
      return 0;
    }
    if (msg === BAD) {
      await send({ v: PROTOCOL, ok: false, state: 'bad-message', detail: 'The message is not JSON.' });
      continue;
    }
    if (isObject(msg) && 'interface' in msg) {
      await relay(msg, read);
      return 0;
    }
    const started = Date.now();
    const reply = answer(ops, msg);
    record(msg, started, reply.ok ? 'ok' : `error ${reply.state}`);
    await send(reply);
  }
}
