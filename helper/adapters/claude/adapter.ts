// The built-in Claude adapter: main() reads one request, sends one answer and exits. See interface/INTERFACE.md. runner.ts runs a review or an Address run.
import * as address from './address.ts';
import { Failure, find, gh, killChildren, NAME, VERSION } from './common.ts';
import * as jobs from './jobs.ts';
import * as reviews from './reviews.ts';

export { runningAny } from './reviews.ts';

type Obj = Record<string, any>;
const SHORT = ['improve', 'reply', 'check', 'explain'];

async function hello(): Promise<Obj> {
  const answer: Obj = { name: NAME, version: VERSION, problem: null };
  try {
    find('claude');
    await gh(['auth', 'token', '--hostname', 'github.com'], undefined, 5);
  } catch (err) {
    if (!(err instanceof Failure)) throw err;
    answer.problem = err.message.slice(0, 200);
  }
  return answer;
}

/** A review's id and an Address run's id are told apart here. */
async function stop(given: Obj): Promise<Obj> {
  if (address.is(String(given.id))) await address.stop(String(given.id));
  else await reviews.stop(given);
  return {};
}

const JOBS: Record<string, (given: Obj) => Obj | Promise<Obj>> = {
  hello, review: reviews.start, reviews: (given) => reviews.listing(given.pr.url), stop,
  address: address.start, addresses: (given) => address.listing(given.pr.url),
  ...Object.fromEntries(SHORT.map((job) => [job, (given: Obj) => jobs.comments(job, given)])),
};

async function handle(request: Obj): Promise<Obj> {
  try {
    if (request.interface !== 2) throw new Failure('The helper and the extension do not match. Update one of them.', 'version');
    const job = Object.hasOwn(JOBS, request.job) ? JOBS[request.job] : undefined;
    if (!job) throw new Failure('This adapter cannot do that.', 'unsupported');
    return { ok: true, output: await job(request.input || {}) };
  } catch (err) {
    if (err instanceof Failure) return { ok: false, error: { code: err.code, message: err.message.slice(0, 200) } };
    console.error(err);      // the person must always get an answer
    return { ok: false, error: { code: 'failed', message: 'The helper could not do this. Try again.' } };
  }
}

function cancel(): never {
  killChildren();
  process.exit(1);
}

/** Resolves with the request. A short job is cancelled when the input closes after it. */
function readRequest(): Promise<Obj> {
  return new Promise((resolve) => {
    let data = Buffer.alloc(0), request: Obj | undefined;
    const ended = () => {
      if (!request) process.exit(1);
      if (SHORT.includes(request.job)) cancel();
    };
    process.stdin.on('data', (chunk: Buffer) => {
      if (request) return;
      data = Buffer.concat([data, chunk]);
      if (data.length < 4 || data.length < 4 + data.readUInt32LE(0)) return;
      request = JSON.parse(data.toString('utf8', 4, 4 + data.readUInt32LE(0))) as Obj;
      resolve(request);
    });
    process.stdin.on('end', ended);
    process.stdin.on('error', ended);
  });
}

export async function main(): Promise<void> {
  process.umask(0o077);
  process.on('SIGTERM', cancel);
  const data = Buffer.from(JSON.stringify({ ...await handle(await readRequest()), interface: 2 }));
  const head = Buffer.alloc(4);
  head.writeUInt32LE(data.length);
  // exit from the callback: exiting straight after a large write cuts it off
  process.stdout.write(Buffer.concat([head, data]), () => process.exit(0));
}

if (import.meta.main) {
  if (process.argv[2] === 'runner') await (await import('./runner.ts')).main(process.argv[3]!);
  else if (process.argv[2] === 'record') await (await import('./record.ts')).serve(process.argv[3]!);
  else await main();
}
