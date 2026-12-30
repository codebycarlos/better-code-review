// Requests that read saved reviews: list_reviews and get_review. Read-only: nothing here writes a file.
//
// get_review reads a review by its id, or by the key a pending comment's marker holds (`review_key` with the pull request).
//
// list_reviews also says which review to show (`pick`): the newest finished one, made at the commit on the page if one was.
import { statSync } from 'node:fs';
import { HostError, SHA, readReport, reviewIdOf, reviewPath, reviewsDir } from './index.ts';
import * as store from './store.ts';

const CALLERS = { list_reviews: ['github', 'extension'], get_review: ['github', 'extension'] };
const PAGE_BYTES = 600000;                                   // one reply must stay under Chrome's 1 MB limit
const LIMITS = { headline: 300, body: 65536, convention: 300, word: 40, id: 120, rule_text: 4000, reason: 600 };
const KEY_MAX = 200;
const COVERAGE_ROWS = 4000;                                  // most rows of coverage sent: every unread file first, then the read ones
const COVERAGE_BYTES = 200000;

const clip = (value: unknown, key: keyof typeof LIMITS): string => (typeof value === 'string' ? value : '').slice(0, LIMITS[key]);
const shaOf = (value: unknown): string => (SHA.test(String(value || '')) ? String(value) : '');
const pageBytes = (): number => Number(process.env.REVIEW_EXT_PAGE_BYTES || PAGE_BYTES);
const jsonBytes = (value: unknown): number => Buffer.byteLength(JSON.stringify(value));
const isObject = (value: unknown): value is Record<string, any> => typeof value === 'object' && value !== null && !Array.isArray(value);

function allowed(msg: Msg, op: keyof typeof CALLERS): void {
  if (!CALLERS[op].includes(msg?.caller as string)) throw new HostError('not-allowed', `${op} is not open to this caller.`);
}

export type ListedReview = {
  id: string; owner: string; repo: string; pr: string; head_sha: string; created_at: string; findings: number; state: string;
};

/** The reviews of one pull request, with no caller check: for the helper's own modules. */
export function findReviews(msg: Msg, unreadable?: { file: string; reason: string }[]): ListedReview[] {
  const folder = reviewsDir();
  try {
    if (!statSync(folder).isDirectory()) return [];
  } catch {
    return [];
  }
  const owner = String(msg.owner ?? ''), repo = String(msg.repo ?? ''), pr = String(msg.pr ?? '');
  return store.listReviews({ repo: `${owner}/${repo}`, pr, folder, unreadable }).map((row) => ({
    id: row.id, owner, repo, pr, head_sha: SHA.test(row.head_sha) ? row.head_sha : '', created_at: row.created_at || '',
    findings: row.findings || 0, state: row.state,
  }));
}

/** The reviews of one pull request, and `pick`: the id of the one to show for `head` (the commit on the page). */
function listReviews(msg: Msg): Record<string, unknown> {
  allowed(msg, 'list_reviews');
  const unreadable: { file: string; reason: string }[] = [];
  const reviews = findReviews(msg, unreadable);
  const given = String(msg.head || '');
  const [row, same] = store.pickReview(reviews, SHA.test(given) ? given : '');
  return { reviews, pick: row ? row.id : '', pick_matches_head: same, unreadable };
}

const positive = (value: unknown): number | null => (Number.isInteger(value) && (value as number) > 0 ? (value as number) : null);

/** One finding as the extension reads it. Every string is cut to a length and empty when the review holds none. */
function slim(finding: any, comment: any = {}): Record<string, unknown> {
  const line = positive(finding.line) ?? positive(comment.line);
  const start = positive(comment.start_line) ?? positive(finding.start_line);
  const lost = isObject(comment.comment) && comment.comment.result === 'not_added' ? { not_added: true } : {};
  return {
    ...lost, id: String(finding.id), path: String(finding.path || ''), line, start_line: line && start && start < line ? start : null,
    side: comment.side === 'LEFT' ? 'LEFT' : 'RIGHT', headline: clip(finding.headline, 'headline'), body: clip(comment.body, 'body'),
    convention: clip(finding.convention, 'convention'), convention_text: clip(finding.convention_text, 'rule_text'),
  };
}

/** The files the review read or did not, for the chips on Files changed, or null without coverage. */
function slimCoverage(report: any): Record<string, unknown>[] | null {
  const files = report.coverage?.files;
  if (!Array.isArray(files)) return null;
  const rows = files.filter((f) => isObject(f) && typeof f.path === 'string' && f.path)
    .map((f) => ({ path: f.path.slice(0, 300), read: f.read !== false, reason_not_read: clip(f.reason_not_read, 'headline') }))
    .sort((a, b) => Number(a.read) - Number(b.read));       // a stable sort: the unread rows come first
  const out: Record<string, unknown>[] = [];
  let size = 2;
  for (const row of rows.slice(0, COVERAGE_ROWS)) {
    const cost = jsonBytes(row) + 1;
    if (size + cost > COVERAGE_BYTES) break;
    out.push(row);
    size += cost;
  }
  return out;
}

/** The key the markers of a review hold: its review_key, else its id. */
const keyOf = (file: string, report: Report): string => String(report.review_key || reviewIdOf(file));

/** [file, report] of the saved review a marker names: the review of this pull request whose key is `review_key`.
 *  Of two with that key the fullest wins, then the newest, as pickReview ranks them. A key no review holds is review-missing. */
function byKey(msg: Msg): [string, Report] {
  const key = msg.review_key;
  if (typeof key !== 'string' || !key || key.length > KEY_MAX) throw new HostError('bad-message', 'review_key must be the key a marker holds');
  for (const row of findReviews(msg).sort((a, b) => store.fullness(b, a))) {
    try {
      const file = reviewPath(row.id);
      const report = readReport(file);
      if (keyOf(file, report) === key) return [file, report];
    } catch (err) {
      if (!(err instanceof HostError)) throw err;
    }
  }
  throw new HostError('review-missing', key.slice(0, 150));
}

/** The verdict, the head commit and one page of findings (with their drafted comment text). Never pr.diff.
 *  `review_id` names the review. With no id, `review_key` with `owner`, `repo` and `pr` does. */
function getReview(msg: Msg): Record<string, unknown> {
  allowed(msg, 'get_review');
  let file: string, report: Report;
  if (msg.review_key != null && !msg.review_id) {
    [file, report] = byKey(msg);
  } else {
    file = reviewPath(msg.review_id);
    report = readReport(file);
  }
  const offset = msg.offset === undefined ? 0 : msg.offset;
  if (typeof offset !== 'number' || !Number.isInteger(offset) || offset < 0) throw new HostError('bad-message', 'offset must be a whole number from 0');
  const comments = new Map((report.comments || []).map((c) => [String(c.finding), c]));
  const every = (report.findings || []).filter((f) => f.id);
  const coverage = offset === 0 ? slimCoverage(report) : null;
  const page: Record<string, unknown>[] = [];
  let size = 2 + (coverage?.length ? jsonBytes(coverage) : 0), i = offset;
  for (; i < every.length; i++) {
    const row = slim(every[i], comments.get(String(every[i]!.id)));
    const cost = jsonBytes(row) + 1;
    if (page.length && size + cost > pageBytes()) break;
    page.push(row);
    size += cost;
  }
  const header = {
    id: reviewIdOf(file), key: keyOf(file, report).slice(0, 120), head_sha: shaOf(report.meta?.head_sha),
    created_at: clip(report.created_at, 'word'),
  };
  return {
    review: header,
    verdict: { decision: String(report.verdict?.decision || '').slice(0, 40), counts: isObject(report.verdict?.counts) ? report.verdict.counts : {} },
    findings: page, next: i < every.length ? i : null, total: every.length, left_out: report.left_out || 0,
    ...(coverage ? { coverage } : {}),
  };
}

export const OPS: Ops = { list_reviews: listReviews, get_review: getReview };
