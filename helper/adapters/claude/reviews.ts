// Saved reviews: one JSON file each, in the format of the interface. Starting, listing and stopping them.
// Stop and the process watching are here for Address runs too (address.ts).
// What the adapter alone needs (the request, the process running it) is in the adapter_job table.
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { closeSync, mkdirSync, openSync, statSync } from 'node:fs';
import path from 'node:path';
import { db, tx } from '../../db.ts';
import { now } from '../../ops/shared.ts';
import { readJson, reviewsFolder, writeAtomic } from '../../ops/store.ts';
import { dataDir } from './common.ts';
import { born, end } from './processes.ts';
import * as pulls from './pulls.ts';

type Obj = Record<string, any>;
type Run = { pid: number | null; born: string | null };

const file = (id: string): string => path.join(reviewsFolder(), id + '.json');
const readReview = (id: string): Obj | null => readJson<Obj>(file(id));
const runOf = (id: string): Run | null => db().query<Run, [string]>('SELECT pid, born FROM adapter_job WHERE id = ?').get(id);
export const given = (id: string): Obj => JSON.parse(db().query<{ data: string }, [string]>('SELECT data FROM adapter_job WHERE id = ?').get(id)!.data);

export function remember(id: string, pid: number): void {
  db().query('UPDATE adapter_job SET pid = ?, born = ? WHERE id = ?').run(pid, born(pid), id);
}

export function alive(id: string): boolean {
  const one = runOf(id);
  return !!one?.pid && !!one.born && born(one.pid) === one.born;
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

/** The reviews this adapter made of this pull request, newest first. Others can put files in the folder: those are not its own. */
function every(url: string): Obj[] {
  let names: string[] = [];
  try {
    names = [...new Bun.Glob('*.json').scanSync({ cwd: reviewsFolder() })];
  } catch { /* none yet */ }
  return names.map((name) => name.slice(0, -5)).filter(runOf).map(readReview)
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
  mkdirSync(reviewsFolder(), { recursive: true, mode: 0o700 });
  return tx((): [string, boolean] => {
    const running = every(url).find((r) => r.state === 'running');
    if (running) return [running.id, false];
    const [slug, number] = pulls.target(url);
    // the helper reads only names of letters, digits, . _ and -, and the interface takes no two - in a row
    const id = `${slug.replaceAll('/', '_')}_${number}_${randomUUID().replaceAll('-', '').slice(0, 12)}`
      .replace(/-{2,}/g, '-').slice(-120).replace(/^[.-]+/, '');
    const time = now();
    db().query('INSERT INTO adapter_job (id, pr, state, data, updated_at) VALUES (?, ?, ?, ?, ?)')
      .run(id, url.toLowerCase(), 'running', JSON.stringify({ ...request, id }), time);
    remember(id, process.pid);
    writeAtomic(file(id), {
      version: 1, id, pr: url, head_sha: head, created_at: time, updated_at: time, state: 'running', findings: null, progress: null,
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

/** Starts `runner <id>` on its own, so that Chrome can quit, with its output in the log. */
export function launch(id: string, log: string): void {
  const out = openSync(log, 'w');
  const child = spawn(process.execPath, runnerCommand(id), { cwd: dataDir(), detached: true, stdio: ['ignore', out, out] });
  closeSync(out);
  child.unref();
  remember(id, child.pid!);
}

/** Ends the run's process and everything it started, when it is still the one that was started. */
export async function endRun(id: string): Promise<void> {
  const pid = runOf(id)?.pid;
  if (pid && alive(id)) await end(pid);
}

export async function start(request: Obj): Promise<Obj> {
  const url = request.pr.url;
  const head = request.pr.head_sha || (await pulls.view(url)).headRefOid;
  const [id, fresh] = claim(request, head);
  if (fresh) {
    const logs = path.join(dataDir(), 'logs');      // not in the reviews folder, which can be the person's own
    mkdirSync(logs, { recursive: true });
    launch(id, path.join(logs, id + '.log'));
  }
  return { id };
}

export async function stop(request: Obj): Promise<void> {
  const id = String(request.id);
  if (!/^[A-Za-z0-9._:-]+$/.test(id) || !statSync(file(id), { throwIfNoEntry: false })?.isFile()) return;
  if (readReview(id)?.state !== 'running') return;
  // saved first, so that the dying runner does not call it failed
  save(id, { state: 'stopped', message: 'You stopped this review.' });
  await endRun(id);
}

/** Whether a review or an Address run is going now. */
export function runningAny(): boolean {
  return db().query<{ id: string }, []>("SELECT id FROM adapter_job WHERE state = 'running'").all().some((r) => alive(r.id));
}
