// Saved reviews: one JSON file each, in the format of the interface. Starting, listing and stopping them.
// What the adapter alone needs (the request, the process running it) is in the adapter_job table.
import { spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { closeSync, mkdirSync, openSync, statSync } from 'node:fs';
import path from 'node:path';
import { db, tx } from '../../db.ts';
import { now } from '../../ops/shared.ts';
import { readJson, writeAtomic } from '../../ops/store.ts';
import { dataDir } from './common.ts';
import * as pulls from './pulls.ts';

const GRACE = 10;
type Obj = Record<string, any>;
type Run = { pid: number | null; born: string | null };

export const folder = (): string => path.join(dataDir(), 'reviews');
const file = (id: string, end = '.json'): string => path.join(folder(), id + end);
const readReview = (id: string): Obj | null => readJson<Obj>(file(id));
const runOf = (id: string): Run | null => db().query<Run, [string]>('SELECT pid, born FROM adapter_job WHERE id = ?').get(id);
export const given = (id: string): Obj => JSON.parse(db().query<{ data: string }, [string]>('SELECT data FROM adapter_job WHERE id = ?').get(id)!.data);

/** pid to [parent pid, start time], of every process that is not a zombie. */
function processes(): Map<number, [number, string]> {
  const ran = spawnSync('ps', ['-axo', 'pid=,ppid=,stat=,lstart='], { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, env: { ...process.env, LC_ALL: 'C', TZ: 'UTC' } });
  const found = new Map<number, [number, string]>();
  for (const line of (ran.stdout ?? '').split('\n')) {
    const hit = /^\s*(\d+)\s+(\d+)\s+(\S+)\s+(.+)$/.exec(line);
    if (hit && !hit[3]!.startsWith('Z')) found.set(Number(hit[1]), [Number(hit[2]), hit[4]!.trim()]);
  }
  return found;
}

const born = (pid: number): string => processes().get(pid)?.[1] ?? '';

export function remember(id: string, pid: number): void {
  db().query('UPDATE adapter_job SET pid = ?, born = ? WHERE id = ?').run(pid, born(pid), id);
}

function alive(id: string): boolean {
  const one = runOf(id);
  return !!one?.pid && !!one.born && born(one.pid) === one.born;
}

/** The process and everything it started. */
function tree(pid: number): Set<number> {
  const all = processes();
  const found = new Set(all.has(pid) ? [pid] : []);
  for (let grew = true; grew;) {
    grew = false;
    for (const [p, [parent]] of all) {
      if (found.has(parent) && !found.has(p)) {
        found.add(p);
        grew = true;
      }
    }
  }
  return found;
}

/** Asks them to end, and ends what is left after 10 seconds by force. */
async function end(pids: Set<number>): Promise<void> {
  pids.delete(process.pid);
  for (const [signal, wait] of [['SIGTERM', GRACE], ['SIGKILL', 2]] as const) {
    for (const pid of pids) {
      try { process.kill(pid, signal); } catch { /* gone */ }
    }
    for (const until = Date.now() + wait * 1000; Date.now() < until;) {
      const left = processes();
      if (![...pids].some((p) => left.has(p))) return;
      await Bun.sleep(100);
    }
  }
}

/** Changes a running review. One that has ended is never changed again. */
export function save(id: string, changes: Obj): Obj | null {
  return tx(() => {
    const review = readReview(id);
    if (!review || review.state !== 'running') return null;
    Object.assign(review, changes, { updated_at: now() });
    if (review.state !== 'running') review.progress = null;
    writeAtomic(file(id), review);
    db().query('UPDATE adapter_job SET state = ?, updated_at = ? WHERE id = ?').run(review.state, review.updated_at, id);
    return review;
  });
}

export function progress(id: string, done: number, total: number): void {
  save(id, { progress: { done, total } });
}

/** A review still marked running whose process is gone becomes failed. */
function checked(review: Obj): Obj {
  if (review.state !== 'running' || alive(review.id)) return review;
  return save(review.id, { state: 'failed', message: 'The review ended without a result. Run it again.' }) ?? readReview(review.id) ?? review;
}

/** This pull request's reviews, newest first. */
function every(url: string): Obj[] {
  let names: string[] = [];
  try {
    names = [...new Bun.Glob('*.json').scanSync({ cwd: folder() })];
  } catch { /* none yet */ }
  return names.map((name) => readReview(name.slice(0, -5)))
    .filter((r): r is Obj => !!r && typeof r === 'object' && String(r.pr ?? '').toLowerCase() === url.toLowerCase())
    .map(checked)
    .sort((a, b) => (`${b.created_at}\0${b.id}` > `${a.created_at}\0${a.id}` ? 1 : -1));
}

export function listing(url: string): Obj {
  const out: Obj[] = [];
  let size = 100;
  for (const review of every(url)) {
    size += Buffer.byteLength(JSON.stringify(review)) + 2;
    if (size > 890_000) break;
    out.push(review);
  }
  return { reviews: out };
}

/** [id, new]: the review running for this pull request, or a new one. One transaction, so there is only ever one. */
function claim(request: Obj, head: string): [string, boolean] {
  const url: string = request.pr.url;
  mkdirSync(folder(), { recursive: true });
  return tx((): [string, boolean] => {
    const running = every(url).find((r) => r.state === 'running');
    if (running) return [running.id, false];
    const [slug, number] = pulls.target(url);
    const id = `${slug.replaceAll('/', ':').replaceAll('-', '.')}:${number}:${randomUUID().replaceAll('-', '').slice(0, 12)}`
      .slice(-120).replace(/^[:.]+/, '');
    const time = now();
    db().query('INSERT INTO adapter_job (id, pr, state, data, updated_at) VALUES (?, ?, ?, ?, ?)')
      .run(id, url.toLowerCase(), 'running', JSON.stringify({ ...request, id }), time);
    remember(id, process.pid);
    writeAtomic(file(id), {
      format: 2, id, pr: url, head_sha: head, created_at: time, updated_at: time, state: 'running', findings: null, progress: null,
      message: null, since_sha: null, summary: null, verdict: null, checks: null, conventions: null, files: null, ticket: null, details: null,
    });
    return [id, true];
  });
}

/** This program again as `runner <id>`. Compiled, the binary is the program; under bun the entry script goes with it. */
function runnerCommand(id: string): string[] {
  const script = Bun.main.startsWith('/$bunfs/') ? [] : [Bun.main];
  return [...script, 'runner', id];
}

export async function start(request: Obj): Promise<Obj> {
  const url = request.pr.url;
  const head = request.pr.head_sha || (await pulls.view(url)).headRefOid;
  const [id, fresh] = claim(request, head);
  if (!fresh) return { id };
  const log = openSync(file(id, '.log'), 'w');
  const child = spawn(process.execPath, runnerCommand(id), { cwd: dataDir(), detached: true, stdio: ['ignore', log, log] });
  closeSync(log);
  child.unref();
  remember(id, child.pid!);
  return { id };
}

export async function stop(request: Obj): Promise<Obj> {
  const id = String(request.id);
  if (!/^[A-Za-z0-9._:-]+$/.test(id) || !statSync(file(id), { throwIfNoEntry: false })?.isFile()) return {};
  if (readReview(id)?.state !== 'running') return {};
  const pid = runOf(id)?.pid;
  const pids = pid && alive(id) ? tree(pid) : new Set<number>();
  save(id, { state: 'stopped', message: 'You stopped this review.' });
  await end(pids);
  return {};
}

/** Whether any review is being run now. */
export function runningAny(): boolean {
  return db().query<{ id: string }, []>("SELECT id FROM adapter_job WHERE state = 'running'").all().some((r) => alive(r.id));
}
