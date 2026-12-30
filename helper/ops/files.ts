// Every changed file of a pull request with the viewer's own Viewed mark: pr_files. It only reads.
//
// The page holds only the files GitHub has drawn, so a count needs this list. It is all or nothing: a list that could not be
// read to its end is `unavailable`, never a short list.
import * as pendingOps from './comments.ts';
import { GitHubError } from './github_comments.ts';
import { HostError } from './index.ts';
import * as threads from './threads.ts';

const CALLERS = ['github', 'extension'];
const FILES = `query($owner:String!,$repo:String!,$pr:Int!,$after:String){repository(owner:$owner,name:$repo){pullRequest(number:$pr){
headRefOid files(first:100,after:$after){totalCount pageInfo{hasNextPage endCursor} nodes{path viewerViewedState additions deletions}}}}}`;
// GitHub says DISMISSED for a file that changed after it was marked as viewed
const STATES: Record<string, string> = { VIEWED: 'viewed', UNVIEWED: 'unviewed', DISMISSED: 'changed' };

/** {head, files} in GitHub's order. Throws GitHubError when the list is not whole. */
export function readFiles(slug: string, pr: number): { head: string; files: unknown[] } {
  let head: string | null | undefined = null, total: number | undefined = 0;
  const files = new Map<string, unknown>();
  for (const [, pull, nodes] of threads.pages(FILES, slug, pr, 'files')) {
    if (head !== null && head !== pull.headRefOid) throw new GitHubError('The pull request changed while its files were read.');
    head = pull.headRefOid;
    total = pull.files.totalCount;
    for (const node of nodes ?? []) {
      const state = STATES[node.viewerViewedState];
      if (!state) throw new GitHubError('GitHub gave a file an unknown state.');
      files.set(node.path, { path: node.path, state, additions: node.additions || 0, deletions: node.deletions || 0 });
    }
  }
  if (files.size !== total) throw new GitHubError('GitHub did not return every file.');
  return { head: head || '', files: [...files.values()] };
}

function prFiles(msg: Msg): Record<string, unknown> {
  if (!CALLERS.includes(msg?.caller as string)) throw new HostError('not-allowed', 'pr_files is not open to this caller.');
  const [slug, pr] = pendingOps.target(msg);
  try {
    return readFiles(slug, pr);
  } catch (err) {   // no gh, not signed in, offline, or a list that is not whole
    return { unavailable: `${(err as Error).constructor.name}: ${(err as Error).message}`.slice(0, 200) };
  }
}

export const OPS: Ops = { pr_files: prFiles };
