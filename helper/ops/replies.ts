// Replies to review threads: reply_send and reply_pending.
//
// reply_send is the only request of the extension that writes something others can see. It reads GitHub first. With a pending
// review of the viewer's the reply goes into that review. reply_pending only ever adds to a pending review, and starts one if
// there is none. Neither sends a second time by itself.
import { db, tx } from '../db.ts';
import * as gc from './github_comments.ts';
import { HostError } from './index.ts';
import * as pull from './pull.ts';
import { pages } from './threads.ts';

const CALLERS = ['github', 'extension'];
const TEXT_MAX = 65000;
const STALE_MS = 10 * 60 * 1000;
const ROWS = '.[] | {id: .id, node_id: .node_id, in_reply_to_id: .in_reply_to_id, body: .body, user: .user.login, '
  + 'review: .pull_request_review_id, url: .html_url}';
const ADDED = 'Added to your pending review. Others see it when you submit.';
const PENDING_COMMENT = 'databaseId pullRequestReview{state}';
const PENDING_THREADS = `query($owner:String!,$repo:String!,$pr:Int!,$after:String){repository(owner:$owner,name:$repo){pullRequest(number:$pr){
id reviews(states:PENDING,first:1){nodes{id}} reviewThreads(first:50,after:$after){pageInfo{hasNextPage endCursor} nodes{id
comments(first:100){nodes{${PENDING_COMMENT}}} tail:comments(last:20){nodes{${PENDING_COMMENT}}}}}}}}`;
const START = 'mutation($pr:ID!){addPullRequestReview(input:{pullRequestId:$pr}){pullRequestReview{id}}}';
const ADD = 'mutation($review:ID!,$thread:ID!,$body:String!){addPullRequestReviewThreadReply(input:{pullRequestReviewId:$review,'
  + 'pullRequestReviewThreadId:$thread,body:$body}){comment{id databaseId url bodyHTML}}}';
type Where = 'thread' | 'pending' | 'elsewhere' | 'unchecked';
const WHERE_WORDS: Record<Where, string> = {
  thread: '',
  pending: 'The reply went into your pending review, so others cannot see it until you submit.',
  elsewhere: 'The reply did not land in this thread. Look at the pull request.',
  unchecked: 'The reply was sent. GitHub could not be read to check where it went.',
};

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

const refused = (reason: string, message: string): Record<string, unknown> => ({ sent: false, reason, message });

/** [root id, the thread's comments in order], or [null, []] for a comment that is not one of this pull request's. */
function threadOf(slug: string, pr: number, comment: number): [number | null, any[]] {
  const rows = gc.rows(`repos/${slug}/pulls/${pr}/comments`, ROWS);
  const found = rows.find((r) => r.id === comment);
  if (!found) return [null, []];
  const root: number = found.in_reply_to_id || found.id;
  return [root, rows.filter((r) => r.id === root || r.in_reply_to_id === root).sort((a, b) => a.id - b.id)];
}

const hasPending = (slug: string, pr: number, viewer: string): boolean =>
  gc.readReviews(slug, pr).some((r) => r.user === viewer && r.state === 'PENDING');

function whereItWent(slug: string, pr: number, root: number, id: number): Where {
  try {
    const [nowRoot, thread] = threadOf(slug, pr, id);
    const row = thread.find((r) => r.id === id);
    if (!row) return 'unchecked';
    if (nowRoot !== root) return 'elsewhere';
    const pending = new Set(gc.readReviews(slug, pr).filter((r) => r.state === 'PENDING').map((r) => r.id));
    return pending.has(row.review) ? 'pending' : 'thread';
  } catch (err) {
    if (err instanceof gc.GitHubError) return 'unchecked';
    throw err;
  }
}

function post(slug: string, pr: number, root: number, text: string): { id: number; node_id: string; url: string } {
  const answer = JSON.parse(gc.gh(['api', '-X', 'POST', `repos/${slug}/pulls/${pr}/comments/${root}/replies`, '--input', '-'],
    JSON.stringify({ body: text })));
  if (!answer?.id) throw new TypeError('GitHub gave no id');
  return { id: answer.id, node_id: answer.node_id || '', url: answer.html_url || '' };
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

function send([owner, repo, pr]: PrKey, comment: number, text: string): Record<string, unknown> {
  const slug = `${owner}/${repo}`;
  let root: number | null, thread: any[];
  try {
    const viewer = gc.readViewer();
    [root, thread] = threadOf(slug, pr, comment);
    if (root === null) return refused('not-found', 'That comment is not on this pull request. Nothing was sent.');
    if (hasPending(slug, pr, viewer)) {
      const { added, ...rest } = addPending([owner, repo, pr], comment, text);
      return { sent: added, ...rest, ...(added ? { where: 'pending' } : {}) };
    }
  } catch (err) {
    if (!(err instanceof gc.GitHubError)) throw err;
    return refused('github', `GitHub could not be read, so nothing was sent. (${err.message.slice(0, 120)})`);
  }
  let reply: ReturnType<typeof post>;
  try {
    reply = post(slug, pr, root, text);
  } catch (err) {
    return refused('github', `GitHub did not confirm the reply. Look at the thread before you send it again. (${(err as Error).message.slice(0, 120)})`);
  }
  const where = whereItWent(slug, pr, root, reply.id);
  const out: Record<string, unknown> = {
    sent: true, reply_id: reply.id, node_id: reply.node_id, url: reply.url, thread: root, where, message: WHERE_WORDS[where],
  };
  // the extension drops the drafts it holds for these
  if (where === 'thread') out.thread_nodes = thread.map((r) => r.node_id).filter(Boolean);
  return out;
}

function replyOf(msg: Msg, op: string): [PrKey, number, string] {
  if (!CALLERS.includes(msg?.caller as string)) throw new HostError('not-allowed', `${op} is not open to this caller.`);
  const [owner, repo, pr] = pull.target(msg);
  const text = cleanText(msg.text), comment = positive(msg.comment_id);
  if (!text) throw new HostError('bad-message', `text of up to ${TEXT_MAX} characters is needed`);
  if (!comment) throw new HostError('bad-message', 'comment_id is needed');
  return [[owner, repo, pr], comment, text];
}

function replySend(msg: Msg): Record<string, unknown> {
  const [key, comment, text] = replyOf(msg, 'reply_send');
  return sending(key, comment,
    () => refused('busy', 'A reply to this comment is already being sent. Look at the thread before you send it again.'),
    () => send(key, comment, text));
}

const replyPending = (msg: Msg): Record<string, unknown> => addPending(...replyOf(msg, 'reply_pending'));

export const OPS: Ops = { reply_send: replySend, reply_pending: replyPending };
