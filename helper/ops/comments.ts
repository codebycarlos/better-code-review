// The request that finds GitHub's id for each finding's pending comment: pending_comments.
//
// A review's findings are saved with no GitHub ids. Once the author has saved them as a pending review, each comment holds a
// hidden marker (github_comments.ts) naming the review and the finding. This reads the viewer's pending comments with gh,
// matches them by marker, and returns each comment's database id (what the page shows as r<id>) and node id, with its path,
// line and body (without the marker), which the copy buttons build their text from. `total` counts every comment in the
// pending review, marked or not, and is left out when gh could not be read. When the bodies would take the reply past
// BODIES_MAX_BYTES, the later rows come without `body`; no row is dropped.
//
// It is asked for only when the review's pull request is open on the page, never from list_reviews. An answer is kept 20
// seconds; a request with `fresh: true` reads GitHub again.
//
// A pending comment whose marker names another review of the pull request comes back in `others`, with that review's key, so
// the extension can load the review the comment came from.
import { cacheRead, cacheWrite } from '../db.ts';
import * as githubComments from './github_comments.ts';
import { HostError, readReport, reviewIdOf, reviewPath } from './index.ts';

const CALLERS = ['github', 'extension'];
const CACHE_SECONDS = 20;
const OTHERS_MAX = 400;                 // most comments of other reviews named in one reply
const BODIES_MAX_BYTES = 600_000;       // Chrome refuses a reply over 1 MB
const NAME = /^[A-Za-z0-9._-]{1,100}$/;

/** The key the markers hold: the report's review_key, else the file's name. */
export const reviewKey = (file: string, report: Report): string => String(report.review_key || reviewIdOf(file));

export function target(msg: Msg): [slug: string, pr: number] {
  const owner = String(msg.owner ?? ''), repo = String(msg.repo ?? ''), pr = String(msg.pr ?? '');
  if (!NAME.test(owner) || !NAME.test(repo) || !/^[0-9]{1,9}$/.test(pr)) throw new HostError('bad-message', 'owner, repo and pr are needed');
  return [`${owner}/${repo}`, Number(pr)];
}

/** The viewer's pending comments, from gh. Kept CACHE_SECONDS per pull request unless fresh. Throws what readPending throws. */
export function readComments(slug: string, pr: number, fresh = false): any[] {
  const key = `${slug}#${pr}`;
  const hit = fresh ? null : cacheRead('pending_comments', key, CACHE_SECONDS);
  if (hit) return hit.comments as any[];
  const { comments } = githubComments.readPending(slug, pr);
  cacheWrite('pending_comments', key, { comments });
  return comments;
}

const size = (value: unknown): number => Buffer.byteLength(JSON.stringify(value));

/** bodies holds [row, body] in reply order. Each body joins its row until one would take the reply past BODIES_MAX_BYTES. */
function addBodies(reply: unknown, bodies: [Record<string, unknown>, string][]): void {
  let used = size(reply);
  for (const [row, body] of bodies) {
    used += size({ body });
    if (used > BODIES_MAX_BYTES) return;
    row.body = body;
  }
}

/** The key a review's comments are marked with. A review the connected agent keeps has no file here: its id is its key. */
export function keyNamed(reviewId: unknown): string {
  try {
    const file = reviewPath(reviewId);
    return reviewKey(file, readReport(file));
  } catch (err) {
    if (err instanceof HostError && typeof reviewId === 'string' && reviewId.includes(':') && githubComments.SAFE.test(reviewId)) return reviewId;
    throw err;
  }
}

function pendingComments(msg: Msg): Record<string, unknown> {
  if (!CALLERS.includes(msg?.caller as string)) throw new HostError('not-allowed', 'pending_comments is not open to this caller.');
  const [slug, pr] = target(msg);
  const key = keyNamed(msg.review_id);
  let found: any[];
  try {
    found = readComments(slug, pr, msg.fresh === true);
  } catch (err) {   // no gh, not signed in, offline: the extension falls back to matching by file, line and text
    return { key, comments: [], unavailable: `${(err as Error).constructor.name}: ${(err as Error).message}`.slice(0, 200) };
  }
  const out: Record<string, unknown>[] = [], others: Record<string, unknown>[] = [], seen = new Set<string>();
  const bodies: [Record<string, unknown>, string][] = [], otherBodies: typeof bodies = [];
  for (const row of found) {
    const mark: githubComments.Marker | null = row.marker;
    if (!mark || seen.has(`${mark.review} ${mark.finding}`) || !Number.isInteger(row.id)) continue;
    seen.add(`${mark.review} ${mark.finding}`);
    const one: Record<string, unknown> = {
      finding: mark.finding, comment_id: row.id, comment_node_id: String(row.node_id || ''), path: row.path || '', line: row.line ?? null,
    };
    if (mark.review === key) {
      out.push(one);
      bodies.push([one, row.body || '']);
    } else if (others.length < OTHERS_MAX) {
      const other = { ...one, review: mark.review };
      others.push(other);
      otherBodies.push([other, row.body || '']);
    }
  }
  const reply: Record<string, unknown> = { key, comments: out, total: found.length };
  if (others.length) reply.others = others;
  addBodies(reply, [...bodies, ...otherBodies]);
  return reply;
}

export const OPS: Ops = { pending_comments: pendingComments };
