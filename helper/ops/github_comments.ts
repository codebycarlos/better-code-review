// The viewer's own pending review comments, through gh: read them, edit one. Nothing here adds or submits.
//
// A comment the agent review added holds a hidden mark: <!-- pr-review:1 review=ID finding=ID match=KEY -->. The last one wins.
// An edit keeps it. A mark with another version is named, and its comment is never edited.
import * as github from './github.ts';

export const VERSION = 1;
export const SAFE = /^[A-Za-z0-9._:/#@+-]{1,120}$/;
export const MARK = /<!--[ \t]*pr-review:([0-9]+)((?:[ \t]+[a-z_]+=[^ \t\n\r\f\v>]+)+)[ \t]*-->/g;
const REVIEWS = '.[] | {id: .id, node_id: .node_id, state: .state, user: .user.login}';
const COMMENTS = '.[] | {id: .id, node_id: .node_id, path: .path, line: .line, start_line: .start_line, side: .side, body: .body, user: .user.login}';
export const ONE = `query($id:ID!){viewer{login} node(id:$id){... on PullRequestReviewComment{body bodyHTML author{login} pullRequestReview{state} pullRequest{number repository{nameWithOwner}}}}}`;
const EDIT = `mutation($id:ID!,$body:String!){updatePullRequestReviewComment(input:{pullRequestReviewCommentId:$id,body:$body}){clientMutationId}}`;

export class GitHubError extends Error {
  override name = 'GitHubError';
}

export type Marker = { version: number; review: string; finding: string; match?: string };

export function gh(args: string[], stdin?: string): string {
  try {
    return github.gh(args, stdin, 60);
  } catch (err) {
    throw new GitHubError((err as Error).message);
  }
}

export function rows(path: string, jq: string): any[] {
  const out: any[] = [];
  for (const line of gh(['api', '--paginate', path, '--jq', jq]).split('\n')) {
    try {
      const row = JSON.parse(line);
      if (typeof row === 'object' && row !== null && !Array.isArray(row)) out.push(row);
    } catch { /* not a row */ }
  }
  return out;
}

export const stripMarker = (body: unknown): string => String(body || '').replace(MARK, '').trimEnd();

/** The last mark of this version, or null. */
export function parseMarker(body: unknown): Marker | null {
  let found: Record<string, string> | null = null;
  for (const hit of String(body || '').matchAll(MARK)) {
    if (Number(hit[1]) !== VERSION) continue;
    found = {};
    for (const part of hit[2]!.split(/[ \t]+/).filter(Boolean)) {
      const at = part.indexOf('=');
      const name = part.slice(0, at);
      if (name === 'review' || name === 'finding' || name === 'match') found[name] = part.slice(at + 1);
    }
  }
  if (!found || !['review', 'finding'].every((k) => SAFE.test(found![k] ?? ''))) return null;
  if ('match' in found && !SAFE.test(found.match!)) return null;
  return { ...found, version: VERSION } as Marker;
}

export function readViewer(): string {
  const login = gh(['api', 'user', '--jq', '.login']).trim();
  if (!login) throw new GitHubError('Cannot tell who is signed in to gh, so nothing was read.');
  return login;
}

export const readReviews = (slug: string, pr: number): any[] => rows(`repos/${slug}/pulls/${pr}/reviews`, REVIEWS);

/** The viewer's own pending review: {viewer, review {id, node_id} or null, comments}. Each comment has its mark apart from its body. */
export function readPending(slug: string, pr: number): { viewer: string; review: { id: number; node_id: string } | null; comments: any[] } {
  const viewer = readViewer();
  const mine = readReviews(slug, pr).find((r) => r.state === 'PENDING' && r.user === viewer);
  if (!mine) return { viewer, review: null, comments: [] };
  const review = { id: mine.id, node_id: mine.node_id };
  const comments = rows(`repos/${slug}/pulls/${pr}/reviews/${review.id}/comments`, COMMENTS)
    .map((row) => ({ ...row, body: stripMarker(row.body), marker: parseMarker(row.body) }));
  return { viewer, review, comments };
}

export function graphql(query: string, fields: Record<string, string> = {}): any {
  const args = ['api', 'graphql', '-f', 'query=' + query];
  for (const [name, value] of Object.entries(fields)) args.push('-f', `${name}=${value}`);
  return JSON.parse(gh(args) || '{}');
}

/** The body of one comment, only when it is the viewer's own and still pending. */
export function readOwn(nodeId: string): string {
  const data = graphql(ONE, { id: nodeId }).data || {};
  const node = data.node;
  if (!node || node.author?.login !== data.viewer?.login || node.pullRequestReview?.state !== 'PENDING') {
    throw new GitHubError('Only your own pending comments can be changed.');
  }
  const body: string = node.body || '';
  if ([...body.matchAll(MARK)].some((hit) => Number(hit[1]) !== VERSION)) {
    throw new GitHubError('This comment was added by a newer version, so it is left as it is.');
  }
  return body;
}

/** The text with a code block left open closed, so that a mark added after it stays hidden. */
export function closed(text: string): string {
  let fence = '';
  for (const line of text.split('\n')) {
    const hit = /^ {0,3}(`{3,}|~{3,})([^]*)/.exec(line);
    // a backtick further along the line makes it inline code, not a fence
    if (!hit || (!fence && hit[1]![0] === '`' && hit[2]!.includes('`'))) continue;
    if (!fence) fence = hit[1]!;
    else if (hit[1]!.startsWith(fence) && !hit[2]!.trim()) fence = '';
  }
  return fence ? text + '\n' + fence : text;
}

/** Replaces the words of one comment and keeps its mark. False, with nothing written, when `still` says the words read
 *  just now are no longer the ones to replace. */
export function editComment(nodeId: string, text: string, still: (body: string) => boolean = () => true): boolean {
  const old = readOwn(nodeId);
  if (!still(stripMarker(old))) return false;
  const mark = [...old.matchAll(MARK)].at(-1)?.[0];
  graphql(EDIT, { id: nodeId, body: mark ? closed(stripMarker(text)) + '\n\n' + mark : stripMarker(text) });
  return true;
}
