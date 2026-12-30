// One agent review. Your Claude gets your review request and runs as you set it up, with your plugins, skills and
// permissions. What it finds goes into your pending review, which is never submitted by this code.
import { createHash } from 'node:crypto';
import { ask, Failure, gh } from './common.ts';
import { shape } from './jobs.ts';
import * as pulls from './pulls.ts';
import * as reviews from './reviews.ts';

type Obj = Record<string, any>;

const MARK = /<!--[ \t]*pr-review:1[ \t][^>]*?match=([A-Za-z0-9._:/#@+-]+)[^>]*-->/g;
const THREADS = `query($owner:String!,$repo:String!,$pr:Int!,$after:String){viewer{login}
repository(owner:$owner,name:$repo){pullRequest(number:$pr){id state
reviews(states:PENDING,first:10){nodes{id author{login}}}
reviewThreads(first:100,after:$after){pageInfo{hasNextPage endCursor}
nodes{comments(first:50){nodes{id fullDatabaseId body author{login}}}}}}}}`;
const START = 'mutation($pull:ID!){addPullRequestReview(input:{pullRequestId:$pull}){pullRequestReview{id}}}';
const ADD = `mutation($review:ID!,$body:String!,$path:String!,$line:Int!,$side:DiffSide!){addPullRequestReviewThread(input:{
pullRequestReviewId:$review,body:$body,path:$path,line:$line,side:$side}){thread{comments(first:1){nodes{id fullDatabaseId}}}}}`;
const TEXT = { type: 'string' };

const SCHEMA = shape({ reviewed: { type: 'boolean' }, problem: TEXT, summary: TEXT, findings: { type: 'array', items: shape({
  path: TEXT, side: { type: 'string', enum: ['RIGHT', 'LEFT'] }, line: { type: 'integer' }, title: TEXT, body: TEXT,
  convention: TEXT }) } });

/** [finding, match] for each. One on a line GitHub takes no comment on is listed as not added, with no match. */
function findingsOf(raw: Obj, files: pulls.File[]): [Obj, string][] {
  const key = (path: string, side: unknown, line: unknown) => JSON.stringify([path, side, line]);
  const lines = new Map<string, { path: string; side: string; n: number; text: string }>();
  for (const f of files) {
    for (const [side, n, , text] of f.lines) lines.set(key(f.path, side, n), { path: f.path, side, n, text: text.trim() });
  }
  const merged = new Map<string, Obj>();
  for (const one of raw.findings ?? []) {
    const where = key(String(one.path ?? ''), String(one.side ?? ''), one.line ?? null);
    const body = String(one.body ?? '').trim();
    const have = merged.get(where);
    if (body && have) have.body += '\n\n' + body;
    else if (body) merged.set(where, { ...one, body });
  }
  return [...merged].map(([where, one], index) => {
    const [path, side, line] = JSON.parse(where);
    const finding: Obj = {
      id: `f${index + 1}`, body: one.body, title: null, path: null, line: null, start_line: null, side: null, convention: null, comment: null,
    };
    if (path && (side === 'RIGHT' || side === 'LEFT') && Number.isInteger(line) && line > 0) Object.assign(finding, { path, side, line });
    const [title, convention] = ['title', 'convention'].map((name) => String(one[name] ?? '').trim().slice(0, 200));
    if (title) finding.title = title;
    if (convention) finding.convention = { title: convention, text: null, source: null, url: null };
    let match = '';
    const hit = lines.get(where);
    if (hit) {
      // which of the lines with these words it is, so that each gets its own key and an edit elsewhere keeps it
      const before = [...lines.values()].filter((o) => o.path === path && o.side === side && o.n < line && o.text === hit.text).length;
      match = createHash('sha256').update([path, side, hit.text, ...(before ? [String(before)] : [])].join('\0')).digest('hex').slice(0, 16);
    } else {
      finding.comment = notAdded('That line is not part of the change on GitHub.');
    }
    return [finding, match];
  });
}

type Seen = { id: string; state: string; pending: string | null; marks: Map<string, Obj> };

async function readThreads(url: string): Promise<Seen> {
  const [slug, number] = pulls.target(url);
  const [owner, repo] = slug.split('/');
  let after = '', first: Obj | null = null, viewer = '';
  const bodies: Obj[] = [];
  for (;;) {
    const args = ['api', 'graphql', '-f', 'query=' + THREADS, '-f', 'owner=' + owner, '-f', 'repo=' + repo, '-F', `pr=${number}`];
    const data = JSON.parse(await gh(after ? [...args, '-f', 'after=' + after] : args)).data;
    const pull = data.repository.pullRequest;
    viewer = data.viewer.login;
    first ??= pull;
    for (const thread of pull.reviewThreads.nodes) bodies.push(...thread.comments.nodes.filter((c: Obj) => c.author?.login === viewer));
    const page = pull.reviewThreads.pageInfo;
    if (!page.hasNextPage) break;
    after = page.endCursor;
  }
  const pending = first!.reviews.nodes.find((r: Obj) => r.author?.login === viewer)?.id ?? null;
  const marks = new Map<string, Obj>();
  for (const comment of bodies) for (const hit of String(comment.body ?? '').matchAll(MARK)) marks.set(hit[1]!, comment);
  return { id: first!.id, state: first!.state, pending, marks };
}

function posted(result: 'added' | 'already_there', comment: Obj): Obj {
  const number = String(comment.fullDatabaseId || '');
  return { result, id: /^[0-9]+$/.test(number) ? Number(number) : null, node_id: comment.id || null, why: null };
}

const notAdded = (why: string) => ({ result: 'not_added', id: null, node_id: null, why: why.slice(0, 200) });

async function mutate(query: string, fields: Obj): Promise<Obj> {
  const args = ['api', 'graphql', '-f', 'query=' + query];
  for (const [name, value] of Object.entries(fields)) args.push(typeof value === 'number' ? '-F' : '-f', `${name}=${value}`);
  return JSON.parse(await gh(args)).data;
}

/** Puts the findings in the person's own pending review. */
async function addComments(reviewId: string, url: string, found: [Obj, string][]): Promise<void> {
  let seen: Seen;
  try {
    seen = await readThreads(url);
  } catch {
    for (const [finding] of found) finding.comment = notAdded('The threads on GitHub could not be read.');
    return;
  }
  let pending = seen.pending, stopped = '';
  for (const [n, [finding, match]] of found.entries()) {
    const marked = seen.marks.get(match);
    if (marked) {
      finding.comment = posted('already_there', marked);
      continue;
    }
    reviews.progress(reviewId, n, found.length);
    if (!stopped) {
      try {
        const current: Seen = pending ? await readThreads(url) : seen;
        if (pending && current.pending !== pending) stopped = 'Your pending review was submitted or deleted.';
        else if (!pending) pending = (await mutate(START, { pull: current.id })).addPullRequestReview.pullRequestReview.id;
      } catch {
        stopped = 'GitHub could not be read.';
      }
    }
    if (stopped) {
      finding.comment = notAdded(stopped);
      continue;
    }
    const body = `${finding.body}\n\n<!-- pr-review:1 review=${reviewId} finding=${finding.id} match=${match} -->`;
    try {
      const data = await mutate(ADD, { review: pending, body, path: finding.path, line: finding.line, side: finding.side });
      finding.comment = posted('added', data.addPullRequestReviewThread.thread.comments.nodes[0]);
    } catch {
      const there = await readThreads(url).then((s) => s.marks.get(match), () => undefined);
      finding.comment = there ? posted('added', there) : notAdded('GitHub refused it.');
    }
  }
}

export async function review(reviewId: string): Promise<void> {
  const given = reviews.given(reviewId);
  const url: string = given.pr.url;
  const head = (await pulls.view(url)).headRefOid;
  reviews.save(reviewId, { head_sha: head });
  const since: string | null = given.since_sha;
  const answer = (await ask(given.instructions + (since ? `\n\nReview only the commits after ${since}.` : ''), { schema: SCHEMA, group: false })).structured_output;
  if (!answer.reviewed) {
    throw new Failure(('Claude could not review this. ' + String(answer.problem ?? '').trim().slice(0, 150)).trim().slice(0, 200));
  }
  // Claude's line numbers are those of the commit it reviewed: they are never put on a diff of another one
  let files: pulls.File[] = [], why = '', changed = false;
  try {
    files = await pulls.files(url);
    changed = (await pulls.view(url)).headRefOid !== head;       // read after the diff, so a push before either shows
    if (changed) why = 'The pull request changed during the review.';
  } catch {
    why = 'The changes could not be read from GitHub.';
  }
  const found = findingsOf(answer, files);
  if (why) for (const [finding] of found) finding.comment = notAdded(why);
  else await addComments(reviewId, url, found.filter(([, match]) => match));
  const done: Obj = {
    state: 'done', findings: found.length ? found.map(([finding]) => finding) : null, summary: String(answer.summary ?? '').trim().slice(0, 4000) || null,
  };
  const notes: string[] = [];
  if (since) {
    done.since_sha = since;
    notes.push(`Claude was asked to review only the commits after ${since.slice(0, 7)}.`);
  }
  if (changed && found.length) notes.push('The pull request changed during the review, so no comments were added.');
  if (notes.length) done.message = notes.join(' ');
  reviews.save(reviewId, done);
}
