// Replies to review threads: reply_pending, for an agent review's replies.
//
// It only ever adds to a pending review of yours, which others cannot see until you submit, and starts one if there is none.
// It never sends a second time by itself.
import { db, tx } from '../db.ts';
import * as gc from './github_comments.ts';
import { HostError } from './index.ts';
import * as pull from './pull.ts';
import { pages } from './threads.ts';

const CALLERS = ['github', 'extension'];
const TEXT_MAX = 65000;
const STALE_MS = 10 * 60 * 1000;
const ADDED = 'Added to your pending review. Others see it when you submit.';
const PENDING_COMMENT = 'databaseId pullRequestReview{state}';
const PENDING_THREADS = `query($owner:String!,$repo:String!,$pr:Int!,$after:String){repository(owner:$owner,name:$repo){pullRequest(number:$pr){
id reviews(states:PENDING,first:1){nodes{id}} reviewThreads(first:50,after:$after){pageInfo{hasNextPage endCursor} nodes{id
comments(first:100){nodes{${PENDING_COMMENT}}} tail:comments(last:20){nodes{${PENDING_COMMENT}}}}}}}}`;
const START = 'mutation($pr:ID!){addPullRequestReview(input:{pullRequestId:$pr}){pullRequestReview{id}}}';
const ADD = 'mutation($review:ID!,$thread:ID!,$body:String!){addPullRequestReviewThreadReply(input:{pullRequestReviewId:$review,'
  + 'pullRequestReviewThreadId:$thread,body:$body}){comment{id databaseId url bodyHTML}}}';
function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === 'EPERM';
  }
}

/** Runs a write to GitHub with a 'sending' row committed first, so a second press cannot write at the same moment.
 *  `busy` answers when another helper holds the row. The row of a helper that died is taken over. */
export function sending<T>([owner, repo, pr]: PrKey, comment: number | string, busy: () => T, work: () => T): T {
  const key: [string, string, number, number | string] = [owner.toLowerCase(), repo.toLowerCase(), pr, comment];
  const match = 'WHERE owner = ? AND repo = ? AND pr = ? AND comment = ?';
  const taken = tx(() => {
    const held = db().query<{ data: string; at: string }, typeof key>(`SELECT data, at FROM reply ${match}`).get(...key);
    if (held && Date.now() - Date.parse(held.at) < STALE_MS && alive(Number(held.data))) return true;
    db().query('INSERT OR REPLACE INTO reply VALUES (?, ?, ?, ?, ?, ?, ?)').run(...key, 'sending', String(process.pid), new Date().toISOString());
    return false;
  });
  if (taken) return busy();
  try {
    return work();
  } finally {
    db().query(`DELETE FROM reply ${match}`).run(...key);
  }
}

const positive = (value: unknown): number | null =>
  typeof value === 'number' && Number.isInteger(value) && value > 0 && value < 1e15 ? value : null;

/** The words as they will be sent or saved, or null. */
export function cleanText(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const text = gc.stripMarker(value.replaceAll('\r\n', '\n')).trim();
  return /\p{Surrogate}/u.test(text) || [...text].length > TEXT_MAX || text.includes('\0') ? null : text;
}

/** Adds the reply to your pending review, starting one if there is none. The reply is never sent without a review's id:
 *  GitHub would post it at once. */
function addPending(key: PrKey, comment: number, text: string): Record<string, any> {
  const no = (reason: string, message: string): Record<string, unknown> => ({ added: false, reason, message });
  const [owner, repo, pr] = key;
  return sending(key, 0, () => no('busy', 'A reply on this pull request is already being added.'), () => {
    let thread: any, pullId = '', review = '';
    try {
      for (const [, found, threads] of pages(PENDING_THREADS, `${owner}/${repo}`, pr, 'reviewThreads')) {
        pullId = found.id;
        review = found.reviews.nodes[0]?.id || '';
        thread = threads.find((t) => [...t.comments.nodes, ...t.tail.nodes].some((c: any) => c.databaseId === comment));
        if (thread) break;
      }
      if (!thread) return no('not-found', 'That comment is not on this pull request. Nothing was added.');
      const root: number = thread.comments.nodes[0].databaseId;
      if ([...thread.comments.nodes, ...thread.tail.nodes].some((c: any) => c.databaseId !== root && c.pullRequestReview?.state === 'PENDING')) {
        return no('pending-reply', 'You already have a pending reply here.');
      }
      review ||= gc.graphql(START, { pr: pullId }).data?.addPullRequestReview?.pullRequestReview?.id || '';
      if (!review) return no('github', 'GitHub did not start a review, so nothing was added.');
    } catch (err) {
      if (!(err instanceof gc.GitHubError)) throw err;
      return no('github', `GitHub did not answer, so nothing was added. (${err.message.slice(0, 120)})`);
    }
    try {
      const reply = gc.graphql(ADD, { review, thread: thread.id, body: text }).data?.addPullRequestReviewThreadReply?.comment;
      if (!reply?.id) throw new gc.GitHubError('GitHub gave no id');
      return {
        added: true, reply_id: reply.databaseId, node_id: reply.id, url: reply.url || '', thread: thread.comments.nodes[0].databaseId,
        ...(reply.bodyHTML ? { html: reply.bodyHTML } : {}), message: ADDED,
      };
    } catch (err) {
      if (!(err instanceof gc.GitHubError)) throw err;
      return no('github', `GitHub did not confirm the reply. Look at the thread before you try again. (${err.message.slice(0, 120)})`);
    }
  });
}

function replyOf(msg: Msg, op: string): [PrKey, number, string] {
  if (!CALLERS.includes(msg?.caller as string)) throw new HostError('not-allowed', `${op} is not open to this caller.`);
  const [owner, repo, pr] = pull.target(msg);
  const text = cleanText(msg.text), comment = positive(msg.comment_id);
  if (!text) throw new HostError('bad-message', `text of up to ${TEXT_MAX} characters is needed`);
  if (!comment) throw new HostError('bad-message', 'comment_id is needed');
  return [[owner, repo, pr], comment, text];
}

const replyPending = (msg: Msg): Record<string, unknown> => addPending(...replyOf(msg, 'reply_pending'));

export const OPS: Ops = { reply_pending: replyPending };
