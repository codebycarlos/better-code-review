// Every comment of a pull request, and Update comment.
//
// comment_update writes the words of one of your own PENDING comments, only while GitHub still holds the text the author
// saw, and keeps its mark.
//
// pr_comments reads the threads and the comments with no line with one GraphQL query, a page at a time. Statuses
// and drafts are the extension's own, in chrome.storage.
import * as pendingOps from './comments.ts';
import * as gc from './github_comments.ts';
import { HostError } from './index.ts';
import * as numbers from './numbers.ts';
import { sending } from './replies.ts';
import * as shared from './shared.ts';

const CALLERS = { pr_comments: ['github', 'extension'], comment_update: ['github', 'extension', 'mcp'] };
const NODE_MAX = 120;
const BODY_MAX = 65536;
const HUNK_MAX = 6000;
const SUBMITTED_SAME_MOMENT = 'Your review was submitted at the same moment, so this edit is public.';
const PAGES_MAX = 30;
const REPLY_MAX_BYTES = 950_000;        // Chrome refuses a reply over 1 MB

const COMMENT = 'id databaseId createdAt body diffHunk author{login} viewerDidAuthor pullRequestReview{state}';
// the end of a thread longer than one page of its comments, to know who spoke last
const TAIL = 'id databaseId author{login} viewerDidAuthor pullRequestReview{state}';
const THREADS = `query($owner:String!,$repo:String!,$pr:Int!,$after:String){viewer{login} repository(owner:$owner,name:$repo){pullRequest(number:$pr){
state author{login} viewerDidAuthor reviewThreads(first:50,after:$after){pageInfo{hasNextPage endCursor} nodes{id isResolved isOutdated path line originalLine diffSide subjectType
comments(first:100){nodes{${COMMENT}}} tail:comments(last:20){nodes{${TAIL}}}}}}}}`;
const ISSUE = `query($owner:String!,$repo:String!,$pr:Int!,$after:String){repository(owner:$owner,name:$repo){pullRequest(number:$pr){
comments(first:100,after:$after){pageInfo{hasNextPage endCursor} nodes{id databaseId createdAt body author{login} viewerDidAuthor}}}}}`;

function allowed(msg: Msg, op: keyof typeof CALLERS): void {
  if (!CALLERS[op].includes(msg?.caller as string)) throw new HostError('not-allowed', `${op} is not open to this caller.`);
}

/** Each page of one connection of the pull request, with the whole reply's data. */
export function* pages(query: string, slug: string, pr: number, field: string): Generator<[data: any, pull: any, nodes: any[]]> {
  const [owner, repo] = slug.split('/');
  let after: string | undefined;
  for (let page = 0; page < PAGES_MAX; page++) {
    const args = ['api', 'graphql', '-f', 'query=' + query, '-f', 'owner=' + owner, '-f', 'repo=' + repo, '-F', `pr=${pr}`];
    if (after) args.push('-f', 'after=' + after);
    const data = JSON.parse(gc.gh(args) || '{}').data || {};
    const pull = data.repository?.pullRequest;
    if (!pull) throw new gc.GitHubError('GitHub did not return this pull request.');
    yield [data, pull, pull[field].nodes];
    const info = pull[field].pageInfo;
    if (!info.hasNextPage) return;
    after = info.endCursor;
  }
  throw new gc.GitHubError('This pull request is too big to read.');
}

/** GitHub's own answer, or the names when it gives none. Two missing names are not the same person. */
function isMine(node: any, viewer: string): boolean {
  const did = node.viewerDidAuthor, login = node.author?.login || '';
  return typeof did === 'boolean' ? did : Boolean(login) && login === viewer;
}

const isPending = (node: any): boolean => node.pullRequestReview?.state === 'PENDING';

/** Who started one conversation and who spoke last. Pending comments are left out: nobody else can see them. */
function threadRow(thread: any, viewer: string) {
  const nodes: any[] = [...(thread.comments?.nodes || [])];
  const seen = new Set(nodes.map((node) => node.id));
  nodes.push(...(thread.tail?.nodes || []).filter((node: any) => !seen.has(node.id)));
  const sent = nodes.filter((node) => !isPending(node));
  const last = sent.at(-1);
  const other = sent.filter((node) => !isMine(node, viewer)).at(-1);
  return {
    id: thread.id || '', resolved: Boolean(thread.isResolved), outdated: Boolean(thread.isOutdated),
    pending: !sent.length, started_mine: nodes.length > 0 && isMine(nodes[0], viewer),
    authors: [...new Set<string>(sent.map((node) => node.author?.login || ''))],
    last_id: last?.databaseId ?? null, last_mine: Boolean(last) && isMine(last, viewer), last_other_id: other?.databaseId ?? null,
  };
}

export type CommentRow = {
  id: number; node_id: string; author: string; mine: boolean; pending: boolean; created_at: string; body?: string; ai: boolean;
  hunk?: string; review?: string; finding?: string; body_cut?: boolean; number?: number;
  thread: string; resolved: boolean; path: string; line: number | null; earlier?: boolean; old: boolean; outdated: boolean;
};
type Place = Pick<CommentRow, 'thread' | 'resolved' | 'path' | 'line' | 'earlier' | 'old' | 'outdated'>;

function row(node: any, viewer: string, place: Place): CommentRow {
  const body: string = node.body || '';
  const mine = isMine(node, viewer);
  const mark = mine ? gc.parseMarker(body) : null;
  const out: CommentRow = {
    id: node.databaseId ?? null, node_id: node.id || '', author: node.author?.login || '', mine, pending: isPending(node),
    created_at: node.createdAt || '', body: gc.stripMarker(body), ai: mine && body.search(gc.MARK) >= 0, ...place,
  };
  if (node.diffHunk) out.hunk = node.diffHunk.slice(-HUNK_MAX);
  if (mark) Object.assign(out, { review: mark.review, finding: mark.finding });
  return out;
}

/** Every comment, in thread order and then those with no line, and one row for each thread. */
export function readAll(slug: string, pr: number) {
  let viewer = '', author = '', own = false, state = '';
  const out: CommentRow[] = [], rows: ReturnType<typeof threadRow>[] = [];
  for (const [data, pull, threads] of pages(THREADS, slug, pr, 'reviewThreads')) {
    viewer = data.viewer?.login || viewer;
    author = pull.author?.login || '';
    own = isMine(pull, viewer);
    state = String(pull.state || '').toLowerCase();
    for (const thread of threads) {
      rows.push(threadRow(thread, viewer));
      const whole = thread.subjectType === 'FILE';
      const place: Place = {
        thread: thread.id || '', resolved: Boolean(thread.isResolved), path: thread.path || '',
        line: whole ? null : (thread.line || thread.originalLine || null),
        earlier: !whole && !thread.line && Boolean(thread.originalLine),
        old: thread.diffSide === 'LEFT', outdated: Boolean(thread.isOutdated),
      };
      out.push(...(thread.comments?.nodes || []).map((node: any) => row(node, viewer, place)));
    }
  }
  for (const [, , nodes] of pages(ISSUE, slug, pr, 'comments')) {
    out.push(...nodes.map((node) => row(node, viewer, { thread: '', resolved: false, path: '', line: null, old: false, outdated: false })));
  }
  return { viewer, author, own, state, comments: out, threads: rows };
}

const size = (value: unknown): number => Buffer.byteLength(JSON.stringify(value));

/** Leaves out what would take the reply past what Chrome accepts; no row is dropped. Bodies come first and hunks get what
 *  is left. A row whose body was left out says so with `body_cut`. Returns how many there are. */
function fit(reply: { comments: CommentRow[] }): number {
  const rows = reply.comments;
  // everything but the bodies and hunks, with room for a body_cut on every row
  let used = size({ ...reply, comments: rows.map(({ body, hunk, ...rest }) => ({ ...rest, body_cut: true })) }), cut = 0;
  for (const one of rows) {
    const add = size({ body: one.body });
    if (used + add > REPLY_MAX_BYTES) {
      delete one.body;
      one.body_cut = true;
      cut++;
    } else {
      used += add;
    }
  }
  for (const one of rows) {
    const add = size({ hunk: one.hunk });
    if (used + add > REPLY_MAX_BYTES) delete one.hunk;
    else used += add;
  }
  return cut;
}

function prComments(msg: Msg): Record<string, unknown> {
  allowed(msg, 'pr_comments');
  const [slug, pr] = pendingOps.target(msg);
  let found: ReturnType<typeof readAll> & { truncated?: number };
  try {
    found = readAll(slug, pr);
  } catch (err) {   // no gh, not signed in, offline: the page's own comments are used
    return { unavailable: `${(err as Error).constructor.name}: ${(err as Error).message}`.slice(0, 200) };
  }
  try {
    numbers.give(shared.where(msg), found.comments);
  } catch { /* the comments are shown without numbers */ }
  const cut = fit(found);
  if (cut) found.truncated = cut;
  return found;
}

function nodeOf(msg: Msg): string {
  const value = msg.node_id;
  if (typeof value !== 'string' || !value || value.length > NODE_MAX || !gc.SAFE.test(value.replaceAll('=', ''))) {
    throw new HostError('bad-message', "node_id must be the comment's GitHub id");
  }
  return value;
}

const words = (text: string): string => text.replaceAll('\r\n', '\n').split('\n').map((line) => line.trimEnd()).join('\n').trim();

type State = 'ok' | 'gone' | 'elsewhere' | 'not-yours' | 'submitted';

/** [state, body] of one comment on a fresh read. elsewhere: it is on another pull request. */
function onGithub(nodeId: string, slug: string, pr: number): [State, string, string?] {
  let data: any;
  try {
    data = gc.graphql(gc.ONE, { id: nodeId }).data || {};
  } catch (err) {
    if (err instanceof gc.GitHubError && err.message.includes('Could not resolve to a node')) return ['gone', ''];
    throw err;
  }
  const node = data.node;
  if (!node || !Object.keys(node).length) return ['gone', ''];
  if (node.author?.login !== data.viewer?.login) return ['not-yours', ''];
  const where = node.pullRequest || {};
  if (where.number !== pr || String(where.repository?.nameWithOwner).toLowerCase() !== slug.toLowerCase()) return ['elsewhere', ''];
  return [node.pullRequestReview?.state === 'PENDING' ? 'ok' : 'submitted', node.body || '', node.bodyHTML];
}

const REFUSED = {
  gone: 'This comment is no longer on GitHub. Your text is kept.',
  'not-yours': 'Only your own pending comments can be changed.',
  submitted: 'Your review was submitted. Nothing was written.',
  elsewhere: 'This comment is on another pull request. Nothing was written.',
  changed: 'The comment changed, so nothing was saved.',
  busy: 'This comment is already being updated. Your text is kept.',
};

const refused = (reason: keyof typeof REFUSED | 'newer', message?: string): Record<string, unknown> =>
  ({ updated: false, reason, message: message || REFUSED[reason as keyof typeof REFUSED] });

/** The refusal, or null when GitHub now holds `text`. */
function write(node: string, slug: string, pr: number, text: string, seen: string): Record<string, unknown> | null {
  try {
    const [state, body] = onGithub(node, slug, pr);
    if (state !== 'ok') return refused(state);
    if (words(gc.stripMarker(body)) === words(text)) return null;
    if (words(gc.stripMarker(body)) !== words(seen)) return refused('changed');
    try {
      if (!gc.editComment(node, text, (now) => [words(seen), words(text)].includes(words(now)))) return refused('changed');
    } catch (err) {
      if (!(err instanceof gc.GitHubError)) throw err;
      const after = onGithub(node, slug, pr)[0];
      if (after !== 'ok') return refused(after);
      if (err.message.includes('newer version')) return refused('newer', err.message);
      throw err;
    }
    return null;
  } catch (err) {
    if (!(err instanceof gc.GitHubError)) throw err;
    throw new HostError('github', `GitHub could not be reached. Your text is kept. (${err.message.slice(0, 120)})`);
  }
}

/** Puts `text` in place of one pending comment of yours, when GitHub still holds `seen`. Its status stays as it is. */
export function commentUpdate(msg: Msg): Record<string, unknown> {
  allowed(msg, 'comment_update');
  const [slug, pr] = pendingOps.target(msg);
  const node = nodeOf(msg);
  const { text: sent, seen } = msg;
  if (typeof sent !== 'string' || !words(gc.stripMarker(sent)) || [...sent].length > BODY_MAX || sent.includes('\0') || typeof seen !== 'string') {
    throw new HostError('bad-message', 'text and seen are needed');
  }
  const text = gc.stripMarker(sent);
  const [owner, repo] = slug.split('/') as [string, string];
  const no = sending([owner, repo, pr], node, () => refused('busy'), () => write(node, slug, pr, text, seen));
  if (no) return no;
  const out: Record<string, unknown> = { updated: true, node_id: node, body: text };
  try {
    const [state, body, html] = onGithub(node, slug, pr);
    if (html) out.html = html;
    if (state === 'submitted') out.message = SUBMITTED_SAME_MOMENT;
    if (body) out.body = gc.stripMarker(body);
  } catch (err) {
    if (!(err instanceof gc.GitHubError)) throw err;
    out.message = 'GitHub could not be read to check the edit. Reload the page.';
  }
  return out;
}

export const OPS: Ops = { pr_comments: prComments, comment_update: commentUpdate };
