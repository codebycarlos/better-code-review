// Address runs: one run changes the code for all the comments it was given. The run is one row of adapter_job: the request and
// what the agent has recorded so far (record.ts).
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { db, tx } from '../../db.ts';
import { now } from '../../ops/shared.ts';
import { ask, dataDir, Failure, git, NAME, refused } from './common.ts';
import { prompt } from './jobs.ts';
import * as processes from './processes.ts';
import * as pulls from './pulls.ts';
import * as reviews from './reviews.ts';

type Obj = Record<string, any>;
type Data = { kind: 'address'; request: Obj; run: Obj; agent?: { pid: number; born: string } };

const ENDED = 'Address ended without a result.';
const SERVER = 'address';

function read(id: string): Data | null {
  const row = db().query<{ data: string }, [string]>('SELECT data FROM adapter_job WHERE id = ?').get(id);
  const data = row && JSON.parse(row.data);
  return data?.kind === 'address' ? data : null;
}

export const is = (id: string): boolean => !!read(id);

/** Changes a run. */
function change(id: string, edit: (run: Obj, request: Obj) => void): Obj {
  return tx(() => {
    const data = read(id)!;
    edit(data.run, data.request);
    db().query('UPDATE adapter_job SET state = ?, data = ?, updated_at = ? WHERE id = ?').run(data.run.state, JSON.stringify(data), now(), id);
    return data.run;
  });
}

/** The run's claude, which leads its own process group, unless its number now belongs to another program. */
function agent(id: string): number | null {
  const one = read(id)?.agent;
  if (!one) return null;
  const born = processes.born(one.pid);
  return born && born !== one.born ? null : one.pid;
}

/** Ends a running run. Comments with nothing recorded get the error. A run that has ended is never ended again. */
function finish(id: string, state: 'done' | 'failed' | 'stopped', message: string | null = null, details: string | null = null): Obj {
  return change(id, (run, request) => {
    if (run.state !== 'running') return;
    Object.assign(run, { state, message, details });
    if (state === 'stopped') return;      // unfinished comments stay as they were
    for (const { key } of request.comments) {
      if (!run.results.some((r: Obj) => r.key === key)) run.results.push({ key, outcome: null, note: null, reply: null, error: message ?? ENDED });
    }
  });
}

/** This pull request's runs, newest first. A run still marked running whose process is gone becomes failed. */
function every(url: string): Obj[] {
  const rows = db().query<{ id: string }, [string]>('SELECT id FROM adapter_job WHERE pr = ? ORDER BY rowid DESC').all(url.toLowerCase());
  return rows.flatMap(({ id }) => {
    const run = read(id)?.run;
    if (!run) return [];
    if (run.state !== 'running' || reviews.alive(id)) return [run];
    const left = agent(id);      // its runner was killed: it must not go on editing
    if (left) processes.kill(left);
    return [finish(id, 'failed', ENDED)];
  });
}

export function listing(url: string): Obj {
  const out: Obj[] = [];
  let size = 100;
  for (const run of every(url)) {
    size += Buffer.byteLength(JSON.stringify(run)) + 2;
    if (size > 890_000) break;
    out.push(run);
  }
  return { runs: out };
}

export function start(request: Obj): Obj {
  const url: string = request.pr.url;
  pulls.target(url);
  mkdirSync(path.join(dataDir(), 'address'), { recursive: true });
  const id = `address:${randomUUID().replaceAll('-', '').slice(0, 16)}`;
  tx(() => {
    if (every(url).some((run) => run.state === 'running')) throw new Failure('Address is already running on this pull request.');
    const run = { id, created_at: now(), state: 'running', progress: { done: 0, total: request.comments.length }, message: null, details: null,
      folder: null, results: [], commits: [] };
    db().query('INSERT INTO adapter_job (id, pr, state, data, updated_at) VALUES (?, ?, ?, ?, ?)')
      .run(id, url.toLowerCase(), 'running', JSON.stringify({ kind: 'address', request, run }), run.created_at);
    reviews.remember(id, process.pid);
  });
  reviews.launch(id, path.join(dataDir(), 'address', id + '.log'));
  return { id };
}

export async function stop(id: string): Promise<void> {
  if (read(id)?.run.state !== 'running') return;
  finish(id, 'stopped', 'You stopped this run.');
  await reviews.endRun(id);
  const left = agent(id);
  if (left) await processes.end(left);
}

/** What the agent says as it works: the folder, a commit it made, or how one comment came out. Throws what it got wrong. */
export async function record(id: string, said: Obj): Promise<void> {
  const data = read(id)!;
  if (data.run.state !== 'running') return;
  const word = (name: string): string | null => (typeof said[name] === 'string' && said[name].trim() ? said[name].trim() : null);
  const key = word('key'), outcome = word('outcome'), folder = word('folder'), commit = word('commit');
  if (key && !data.request.comments.some((c: Obj) => c.key === key)) throw new Failure('No comment has that key.');
  if (key && outcome !== 'addressed' && outcome !== 'not_addressed') throw new Failure('outcome is addressed or not_addressed.');
  let made: Obj | null = null;
  if (commit) {
    const where = folder ?? data.run.folder;
    if (!where) throw new Failure('Send folder first.');
    if (!/^[0-9a-f]{7,40}$/.test(commit)) throw new Failure('commit is a commit hash.');
    const [hash, title, ...rest] = (await git(where, ['show', '-s', '--format=%H%x00%s%x00%b', commit, '--'])).split('\0');
    const [slug] = pulls.target(data.request.pr.url);
    made = { hash, title, description: rest.join('').trim() || null, url: `https://github.com/${slug}/commit/${hash}` };
  }
  change(id, (run) => {
    if (run.state !== 'running') return;
    if (folder) run.folder = folder;
    if (made && !run.commits.some((c: Obj) => c.hash === made.hash)) run.commits.push(made);
    if (key) {
      const result = { key, outcome, note: word('note')?.slice(0, 2000) ?? null, reply: word('reply')?.slice(0, 10000) ?? null, error: null };
      run.results = [...run.results.filter((r: Obj) => r.key !== key), result];
      run.progress = { done: run.results.length, total: run.progress.total };
    }
  });
}

/** The MCP server that gives the agent `record` for this run. */
function server(id: string): Obj {
  const script = Bun.main.startsWith('/$bunfs/') ? [] : [Bun.main];
  return { mcpServers: { [SERVER]: { command: process.execPath, args: [...script, 'record', id] } } };
}

export async function run(id: string): Promise<void> {
  let message: string | null = ENDED, details: string | null = null, state: 'done' | 'failed' = 'failed';
  try {
    const result = await ask(prompt(read(id)!.request), {
      extra: ['--mcp-config', JSON.stringify(server(id)), '--allowedTools', `mcp__${SERVER}__record`],
      started: (pid) => tx(() => {
        const data = { ...read(id)!, agent: { pid, born: processes.born(pid) } };
        db().query('UPDATE adapter_job SET data = ? WHERE id = ?').run(JSON.stringify(data), id);
      }),
    });
    const { run } = read(id)!;
    const why = refused(result);      // a refused commit or push, even with every comment recorded
    if (why) ({ message, details } = why);
    else if (run.results.length) [state, message] = ['done', null];
    else details = String(result.result ?? '').slice(0, 20000) || null;
  } catch (err) {
    message = `${NAME} could not finish. Try again.`;
    if (err instanceof Failure) ({ message, details } = err);
    else throw err;
  } finally {
    finish(id, state, message, details);
  }
}
