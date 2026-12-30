// review_status: what the saved reviews of a pull request say is running, how the last one ended, and the review to show.
import { statSync } from 'node:fs';
import path from 'node:path';
import { cacheRead, cacheWrite } from '../db.ts';
import * as gc from './github_comments.ts';
import { HostError, readReport, reviewPath } from './index.ts';
import * as pull from './pull.ts';
import * as store from './store.ts';

const CALLERS = ['github', 'extension'];

function seconds(stamp: unknown): number {
  const at = Date.parse(String(stamp).slice(0, 19) + 'Z');
  return Number.isNaN(at) ? 0 : Math.floor(at / 1000);
}

function load(row: { id: string }): Partial<ReviewFile> {
  try {
    return readReport(reviewPath(row.id)).shared;
  } catch (err) {
    if (err instanceof HostError) return {};
    throw err;
  }
}

function quiet(name: string): number {
  try {
    return Math.max(0, Math.floor((Date.now() - statSync(path.join(store.reviewsFolder(), name + '.json')).mtimeMs) / 1000));
  } catch {
    return 0;
  }
}

/** The reviewed commit's message, as the commit block shows it, or null when GitHub cannot be read. A commit never changes. */
function commitOf(slug: string, sha: string): Record<string, unknown> | null {
  const key = `${slug}@${sha}`.toLowerCase();
  let message = cacheRead('commit', key, 30 * 24 * 3600)?.message as string | undefined;
  if (message === undefined) {
    try {
      message = gc.gh(['api', `repos/${slug}/commits/${sha}`, '--jq', '.commit.message']).trim().slice(0, 4000);
    } catch {
      return null;
    }
    if (!message) return null;
    cacheWrite('commit', key, { message });
  }
  const [title = '', ...rest] = message.split('\n');
  return { hash: sha, title, description: rest.join('\n').trim() || null, url: `https://github.com/${slug}/commit/${sha}` };
}

function runningReply(startedAt: string, data: any, name: string): Record<string, unknown> {
  const progress = data.progress || {};
  return {
    stage: '', stage_key: '', done: progress.done ?? null, of: progress.total ?? null, started_at: startedAt,
    elapsed_seconds: Math.max(0, Math.floor(Date.now() / 1000) - seconds(startedAt)), quiet_seconds: quiet(name),
    message: data.message ?? '', can_stop: false,
  };
}

const ended = (state: string, headline: string, reason: unknown = '', at = ''): Record<string, unknown> =>
  ({ state, headline, reason, not_added: 0, checks: [], log_tail: [], started_at: '', finished_at: at });

/** What adding the comments came to, from the review's own findings, else null. */
function commentsOf(data: any): Record<string, unknown> | null {
  const results: any[] = (data.findings || []).map((f: any) => f.comment).filter(Boolean);
  if (!results.length) return null;
  const count = (result: string): number => results.filter((c) => c.result === result).length;
  const added = count('added'), failed = count('not_added');
  const why = results.find((c) => c.result === 'not_added')?.why || '';
  return { state: failed ? 'partial' : 'done', reason: why, added, skipped: count('already_there'), failed, total: added + failed };
}

/** [running, last]: whether the newest saved review is still running, or how it ended when that was not a review. `rows` are newest first. */
function runState(rows: ReviewRow[]): [Record<string, unknown> | null, Record<string, unknown> | null] {
  const newest: any = rows[0] ? load(rows[0]) : {};
  if (newest.state === 'running') return [runningReply(newest.created_at, newest, rows[0]!.id), null];
  if (newest.state === 'stopped') return [null, ended('stopped', 'Stopped', newest.message ?? '', newest.created_at)];
  if (newest.state === 'failed') return [null, ended('failed', 'The agent review failed', newest.message ?? '', newest.created_at)];
  return [null, null];
}

function reviewStatus(msg: Msg): Record<string, unknown> {
  if (!CALLERS.includes(msg?.caller as string)) throw new HostError('not-allowed', 'review_status is not open to this caller.');
  const [owner, repo, pr] = pull.target(msg);
  const unreadable: { file: string; reason: string }[] = [];
  const rows = store.listReviews({ repo: `${owner}/${repo}`, pr, unreadable });
  let [running, last] = runState(rows);
  let review: Record<string, unknown> | null = null, comments: Record<string, unknown> | null = null;
  const done = rows.filter((r) => r.state === 'done');
  if (done.length) {
    const head = String(msg.head || '');
    const [picked, same] = store.pickReview(done, head);
    const row = picked!;
    const data: any = load(row);
    const skipped: any[] = (data.checks || []).filter((c: any) => c.state === 'failed');
    review = {
      id: row.id, head_sha: row.head_sha, created_at: row.created_at, findings: row.findings, matches_head: head ? same : null,
      decision: row.verdict, rules: data.conventions?.count ?? null, message: data.message || '',
      commit: commitOf(`${owner}/${repo}`, row.head_sha),
    };
    comments = commentsOf(data);
    if (skipped.length && !last && !running) {
      last = ended('partial', 'Reviewed, but this check did not run', skipped.map((c) => c.name).join(', ').slice(0, 200), row.created_at);
    }
  }
  return { running, last, review, comments, unreadable };
}

export const OPS: Ops = { review_status: reviewStatus };
