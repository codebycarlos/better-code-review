// One read-only request for GitHub's Checks tab: pr_checks (the pull request's checks, sorted, with the red ones that were
// already red on the base branch). The extension labels GitHub's own rows with it and draws no list of its own.
//
// It reads GitHub through `gh` and nothing else: no git, no model, no write. Chrome starts the helper afresh for each message, so the
// 60-second cache is in the database, not memory. A gh that is missing, signed out or offline is a normal reply with
// `unavailable` set, never an error (the page then gets no labels).
//
//     pr_checks {owner, repo, pr}
//         base         the pull request's base branch
//         checks       [{name, workflow, state, link, inherited, note}] failed first, then cancelled, pending, passed, skipped
//                      state is failed, cancelled, pending, passed or skipped
//                      inherited is true when the same check also failed in the base branch's last build, false when it passed there,
//                      null when that could not be told; note says which in plain words (only on a failed check)
//         counts       {total, failed, cancelled, pending, passed, skipped, inherited}
//         unavailable  why gh could not be read, or ""
//         cached       true when the answer is under a minute old
//
// Who may call it (CALLERS): a GitHub tab (`caller` "github") and the extension's own pages (`caller` "extension").
import { cacheRead, cacheWrite } from '../db.ts';
import * as github from './github.ts';
import { HostError, SHA } from './index.ts';
import * as pull from './pull.ts';

const CALLERS = ['github', 'extension'];
const TTL = 60;
const CHECKS_MAX = 150;
const RUNS_LOOKED_AT = 40;
const JOBS_READ = 4;
const BRANCH = /^[A-Za-z0-9._/@+#-]{1,255}$/;
const LINK = /^https:\/\/github\.com\/[^\s]{1,400}$/;
const ORDER = ['failed', 'cancelled', 'pending', 'passed', 'skipped'];
const BUCKET: Record<string, string> = { fail: 'failed', cancel: 'cancelled', pending: 'pending', pass: 'passed', skipping: 'skipped' };
const BY_STATE: Record<string, string> = {
  FAILURE: 'failed', ERROR: 'failed', TIMED_OUT: 'failed', STARTUP_FAILURE: 'failed', PENDING: 'pending', QUEUED: 'pending',
  IN_PROGRESS: 'pending', WAITING: 'pending', CANCELLED: 'cancelled', SKIPPED: 'skipped', NEUTRAL: 'skipped', STALE: 'skipped',
};
const RED = ['failure', 'timed_out', 'startup_failure'];

type Check = { name: string; workflow: string; state: string; link: string; inherited: boolean | null; note: string };

function ghJson(args: string[]): any {
  const [out, line, code] = github.run(args);
  if (code !== 0) throw new Error(line || 'gh failed');
  try {
    return JSON.parse(out);
  } catch {
    throw new Error(line || 'gh gave no readable answer');
  }
}

/** The kept answer when it is fresh (marked cached), else make() kept for next time. An answer that is unavailable is not kept. */
export function cached(name: string, key: string, make: () => Record<string, unknown>, ttl = TTL): Record<string, unknown> {
  const hit = cacheRead(name, key, ttl);
  if (hit) return { ...hit, cached: true };
  const reply = make();
  if (!reply.unavailable) {
    try {
      cacheWrite(name, key, reply);
    } catch { /* the answer is still good */ }
  }
  return { ...reply, cached: false };
}

function branchOf(value: unknown): string {
  const text = typeof value === 'string' ? value.trim() : '';
  return BRANCH.test(text) && !text.startsWith('-') ? text : '';
}

const words = (value: unknown, limit: number): string => (typeof value === 'string' ? value.trim().split(/\s+/).join(' ').slice(0, limit) : '');
const linkOf = (value: unknown): string => (typeof value === 'string' && LINK.test(value) ? value : '');
const dicts = (value: unknown): any[] => (Array.isArray(value) ? value.filter((r) => typeof r === 'object' && r !== null && !Array.isArray(r)) : []);

function checkRow(raw: any): Check {
  const state = BUCKET[String(raw.bucket || '').toLowerCase()] ?? BY_STATE[String(raw.state || '').toUpperCase()] ?? 'passed';
  return { name: words(raw.name, 200), workflow: words(raw.workflow, 200), state, link: linkOf(raw.link), inherited: null, note: '' };
}

/** workflow name -> the newest finished build of it on the base branch, from gh run list. */
function lastBuilds(slug: string, base: string): Map<string, any> {
  const runs = ghJson(['run', 'list', '--repo', slug, '--branch', base, '--limit', String(RUNS_LOOKED_AT),
    '--json', 'name,workflowName,conclusion,status,databaseId']);
  const found = new Map<string, any>();
  for (const run of dicts(runs)) {
    if (String(run.status) !== 'completed') continue;
    const name = words(run.workflowName || run.name, 200);
    if (name && !found.has(name)) found.set(name, run);
  }
  return found;
}

/** job name -> conclusion, of one build of the base branch. */
function jobsOf(slug: string, runId: number): Map<string, string> {
  const data = ghJson(['run', 'view', String(runId), '--repo', slug, '--json', 'jobs']);
  return new Map(dicts(data?.jobs).map((j) => [words(j.name, 200), String(j.conclusion || '')]));
}

/** Sets inherited and note on one failed row, given the base branch's last build of its workflow and that build's jobs (null: unread). */
function judge(row: Check, build: any, jobs: Map<string, string> | null, base: string): void {
  const flow = row.workflow;
  const conclusion = String(build.conclusion || '');
  const broke = `It passed on ${base} in its last build, so this pull request probably broke it.`;
  if (conclusion === 'success') {
    Object.assign(row, { inherited: false, note: broke });
  } else if (!RED.includes(conclusion)) {
    row.note = `The last build of ${flow} on ${base} ended as ${conclusion || 'unfinished'}, so there is nothing to compare.`;
  } else if (!jobs) {
    row.note = `${flow} failed on ${base} in its last build, but its jobs could not be read.`;
  } else {
    const seen = jobs.get(row.name);
    if (seen === undefined) row.note = `${flow} failed on ${base} in its last build, but this check is not in it.`;
    else if (RED.includes(seen)) {
      Object.assign(row, { inherited: true, note: `It also failed on ${base} in its last build, so this pull request probably did not cause it.` });
    } else Object.assign(row, { inherited: false, note: broke });
  }
}

/** The jobs of a build, read once and kept in opened; at most JOBS_READ builds are opened. null when not read. */
function openJobs(slug: string, runId: unknown, opened: Map<unknown, Map<string, string> | null>): Map<string, string> | null {
  if (opened.has(runId)) return opened.get(runId)!;
  opened.set(runId, null);
  if (!Number.isInteger(runId) || opened.size > JOBS_READ) return null;
  try {
    opened.set(runId, jobsOf(slug, runId as number));
  } catch { /* stays unread */ }
  return opened.get(runId)!;
}

/** Fills inherited and note on each failed row from the base branch's last builds. A failure leaves a note. */
function compareWithBase(rows: Check[], slug: string, base: string): void {
  const failed = rows.filter((r) => r.state === 'failed');
  if (!failed.length || !base) return;
  let builds: Map<string, any>;
  try {
    builds = lastBuilds(slug, base);
  } catch {
    for (const r of failed) r.note = `Could not read the last builds of ${base} to compare.`;
    return;
  }
  const opened = new Map<unknown, Map<string, string> | null>();
  for (const r of failed) {
    const build = builds.get(r.workflow);
    if (!build) r.note = `No recent finished build of ${r.workflow || 'this check'} on ${base} to compare with.`;
    else judge(r, build, openJobs(slug, build.databaseId, opened), base);
  }
}

const order = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

function readChecks(slug: string, pr: string): Record<string, unknown> {
  const out = { base: '', head: '', checks: [] as Check[], counts: {} as Record<string, number>, unavailable: '' };
  try {
    const info = ghJson(['pr', 'view', pr, '--repo', slug, '--json', 'baseRefName,headRefOid']);
    out.base = branchOf(info?.baseRefName);
    const head = String(info?.headRefOid || '');
    out.head = SHA.test(head) ? head : '';

    const [stdout, line] = github.run(['pr', 'checks', pr, '--repo', slug, '--json', 'name,state,bucket,link,workflow']);
    let raw: unknown = [];
    try {
      raw = JSON.parse(stdout);
    } catch {
      if (!/no checks reported/i.test(line)) throw new Error(line || 'gh gave no readable answer');
    }
    const rows = dicts(raw).map(checkRow)
      .sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state) || order(a.workflow, b.workflow) || order(a.name, b.name))
      .slice(0, CHECKS_MAX);
    compareWithBase(rows, slug, out.base);
    out.checks = rows;
  } catch (err) {
    out.unavailable = (err as Error).message.slice(0, 200);
    return out;
  }
  out.counts = Object.fromEntries(ORDER.map((s) => [s, out.checks.filter((r) => r.state === s).length]));
  out.counts.total = out.checks.length;
  out.counts.inherited = out.checks.filter((r) => r.inherited === true).length;
  return out;
}

function prChecks(msg: Msg): Record<string, unknown> {
  if (!CALLERS.includes(msg?.caller as string)) throw new HostError('not-allowed', 'pr_checks is not open to this caller.');
  const [owner, repo, pr] = pull.target(msg);
  const slug = `${owner}/${repo}`;
  return cached('checks', `${slug}#${pr}`, () => readChecks(slug, String(pr)));
}

export const OPS: Ops = { pr_checks: prChecks };
