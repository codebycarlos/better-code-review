// What happened after a comment, with no agent: reply_facts and since_check. Both only read.
//
// A comment's line is followed through each later commit of the pull request, so `touches` says whether a commit changed that
// line ("line"), only its file ("file") or neither (""). Commits come from GitHub, one call for each. A merge that
// does not follow on from the last commit applied is compared with that commit. After a force
// push the old positions may be gone.
import * as github from './github.ts';
import * as gc from './github_comments.ts';
import { HostError, SHA } from './index.ts';
import * as pull from './pull.ts';

const CALLERS = ['github', 'extension'];
const FACTS_MAX = 10;
const COMMITS_MAX = 30;
const LISTED_MAX = 250;                 // GitHub lists no more commits of a pull request than this
const NEAR = 3;
const DIFF_MAX = 2000;
const DIFFS_MAX = 8000;
const THREAD_MAX = 20;
const BODY_MAX = 4000;
const CODE_AROUND = 15;
const CODE_MAX = 3000;
const LINE_CHARS = 500;
const FILE_BYTES = 2000000;
const FACTS_BYTES = 600000;

const PULL_COMMITS = '.[] | {sha: .sha, parents: [.parents[].sha], message: .commit.message, author: .author.login, '
  + 'date: .commit.committer.date}';
const COMMENTS = '.[] | {id: .id, node_id: .node_id, in_reply_to_id: .in_reply_to_id, body: .body, user: .user.login, '
  + 'path: .path, line: .line, original_line: .original_line, original_start_line: .original_start_line, '
  + 'side: .side, subject_type: .subject_type, original_commit_id: .original_commit_id, created_at: .created_at, '
  + 'diff_hunk: .diff_hunk, review: .pull_request_review_id}';
const REVIEWS = '.[] | {id: .id, state: .state, user: .user.login, commit_id: .commit_id, submitted_at: .submitted_at, body: .body}';
const HUNK = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/;

/** [old start, old count, new start, new count] */
type Block = [number, number, number, number];
type Lines = [number, number];
type Found = { status: string; path: string; patch: string | undefined };

function allowed(msg: Msg, op: string): void {
  if (!CALLERS.includes(msg?.caller as string)) throw new HostError('not-allowed', `${op} is not open to this caller.`);
}

function idsOf(msg: Msg, most: number | null, least: number): number[] {
  const ids = msg.comment_ids;
  if (!Array.isArray(ids) || ids.length < least || (most !== null && ids.length > most) || !ids.every((i) => Number.isInteger(i))) {
    throw new HostError('bad-message', `comment_ids must be ${most ? `${least} to ${most}` : 'a list of'} comment numbers`);
  }
  return ids;
}

const isSha = (value: unknown): boolean => typeof value === 'string' && SHA.test(value);

/** The changed runs of one file's patch, context left out. */
function blocksOf(patch: string): Block[] {
  const blocks: Block[] = [];
  let run: Block | null = null, old = 0, fresh = 0, inside = false;
  for (const line of [...patch.split('\n'), ' ']) {
    const hit = HUNK.exec(line);
    const sign = line.slice(0, 1);
    if (sign === '-' || sign === '+') {
      if (!inside) continue;
      run ??= [old, 0, fresh, 0];
      if (sign === '-') {
        run[1]++;
        old++;
      } else {
        run[3]++;
        fresh++;
      }
      continue;
    }
    if (run) {
      blocks.push(run);
      run = null;
    }
    if (hit) {
      inside = true;
      old = Number(hit[1]) + (hit[2] === '0' ? 1 : 0);
      fresh = Number(hit[3]) + (hit[4] === '0' ? 1 : 0);
    } else if (sign === ' ') {
      old++;
      fresh++;
    }
  }
  return blocks;
}

function reaches([start, count]: Block, first: number, last: number): boolean {
  if (!count) return first < start && start <= last;
  return start + count - 1 >= first && start <= last;
}

/** Where lines first..last are after these changes. */
function moved(blocks: Block[], first: number, last: number): Lines {
  const place = (line: number, end: boolean): number => {
    let delta = 0;
    for (const [old, oldCount, fresh, freshCount] of blocks) {
      if (line >= old && line < old + oldCount) return end ? fresh + Math.max(freshCount - 1, 0) : fresh;
      if (old + oldCount <= line) delta += freshCount - oldCount;
    }
    return line + delta;
  };
  const top = Math.max(1, place(first, false));
  return [top, Math.max(top, place(last, true))];
}

function nearHunk(hit: RegExpExecArray, at: Lines | null): boolean {
  if (!at) return true;
  const start = Number(hit[1]), count = Number(hit[2] ?? 1);
  return start + Math.max(count, 1) - 1 >= at[0] - NEAR && start <= at[1] + NEAR;
}

/** The hunks of a patch that reach lines first..last; with none named, the start of the patch. */
function excerpt(patch: string, at: Lines | null): string {
  const hunks: { near: boolean; lines: string[] }[] = [];
  for (const line of patch.split('\n')) {
    const hit = HUNK.exec(line);
    if (hit) hunks.push({ near: nearHunk(hit, at), lines: [line] });
    else hunks.at(-1)?.lines.push(line);
  }
  const text = hunks.filter((h) => h.near).map((h) => h.lines.join('\n')).join('\n').replace(/\n+$/, '');
  return text.length <= DIFF_MAX ? text : text.slice(0, DIFF_MAX) + '\n[diff cut]';
}

/** Commits and comparisons of one pull request, from GitHub. Each is read once. */
class Source {
  slug: string;
  cache = new Map<string, any[] | null>();

  constructor(owner: string, repo: string) {
    this.slug = `${owner}/${repo}`;
  }

  githubFiles(ref: string): any[] | null {
    if (!this.cache.has(ref)) {
      try {
        this.cache.set(ref, JSON.parse(gc.gh(['api', `repos/${this.slug}/${ref}`])).files || []);
      } catch {
        this.cache.set(ref, null);
      }
    }
    return this.cache.get(ref)!;
  }

  /** What ref ('commits/sha' or 'compare/a...b') did to file: {status, path, patch}, 'untouched' for nothing,
   *  null for unreadable. */
  file(ref: string, file: string): Found | 'untouched' | null {
    const files = this.githubFiles(ref);
    if (!files) return null;
    for (const one of files) {
      if ((one.previous_filename || one.filename) !== file) continue;
      let patch: string | undefined = one.patch ?? undefined;
      if (one.status === 'renamed' && !one.changes) patch = patch || '';
      const status = ({ removed: 'D', renamed: 'R', added: 'A' } as Record<string, string>)[one.status] ?? 'M';
      return { status, path: one.filename, patch };
    }
    return files.length >= 300 ? null : 'untouched';
  }
}

function readPull(msg: Msg, most: number | null, least = 1) {
  const [owner, repo, pr] = pull.target(msg);
  const slug = `${owner}/${repo}`;
  const ids = idsOf(msg, most, least);
  let commits: any[], comments: any[], head: string;
  try {
    commits = gc.rows(`repos/${slug}/pulls/${pr}/commits`, PULL_COMMITS);
    comments = gc.rows(`repos/${slug}/pulls/${pr}/comments`, COMMENTS);
    head = gc.gh(['api', `repos/${slug}/pulls/${pr}`, '--jq', '.head.sha']).trim();
  } catch (err) {
    throw unread(err);
  }
  commits = commits.filter((c) => isSha(c.sha));
  if (!isSha(head)) throw new HostError('github', 'GitHub did not return this pull request.');
  return { owner, repo, pr, ids, commits, comments, head, source: new Source(owner, repo) };
}

function unread(err: unknown): unknown {
  if (!(err instanceof gc.GitHubError)) return err;
  return new HostError('github', `GitHub could not be read. Try again. (${err.message.slice(0, 120)})`);
}

/** Whether commit comes after sha, going back through the parents of the listed commits. */
function descends(commits: any[], commit: any, sha: string): boolean {
  const by = new Map(commits.map((c) => [c.sha, c]));
  const queue: string[] = [...(commit.parents || [])];
  const seen = new Set<string>();
  while (queue.length) {
    const one = queue.pop()!;
    if (one === sha) return true;
    if (seen.has(one)) continue;
    seen.add(one);
    queue.push(...(by.get(one)?.parents || []));
  }
  return false;
}

/** What the commits after one comment did to its line and file. */
function follow(source: Source, commits: any[], comment: any, head: string) {
  const file: string = comment.path || '';
  const endLine: number = comment.original_line || comment.line;
  const whole = comment.subject_type === 'file' || !endLine;
  const oldSide = comment.side === 'LEFT';
  const madeAt: string = comment.original_commit_id || '';
  const order = commits.map((c) => c.sha);
  // a list cut short cannot say whether a commit it leaves out was rewritten
  const unlisted = commits.length >= LISTED_MAX && !order.includes(madeAt);
  const rewritten = !unlisted && !order.includes(madeAt);
  const since = unlisted ? [] : rewritten
    ? commits.filter((c) => String(c.date || '') > String(comment.created_at || ''))
    : commits.slice(order.indexOf(madeAt) + 1);
  const cut: string[] = [];
  if (commits.length >= LISTED_MAX) cut.push(`GitHub lists only ${LISTED_MAX} commits of this pull request.`);
  if (unlisted) cut.push('What happened after this comment is not known.');
  if (since.length > COMMITS_MAX) cut.push(`Only the first ${COMMITS_MAX} of ${since.length} commits since the comment were read.`);
  let lines: Lines | null = whole || oldSide || unlisted ? null : [Math.min(comment.original_start_line || endLine, endLine), endLine];
  const out: Record<string, unknown>[] = [];
  let spent = 0, name = file, last = madeAt;     // last: the version that lines and name are true of
  for (const commit of since.slice(0, COMMITS_MAX)) {
    const row = {
      sha: commit.sha, message: String(commit.message || '').slice(0, 500), author: commit.author || '', date: commit.date || '',
      merge: (commit.parents || []).length > 1, touches: '', path: name, start: 0, end: 0, diff: '',
    };
    out.push(row);
    // A commit on a side branch leaves the line alone: the merge that brings it in carries its changes.
    let ref = `commits/${commit.sha}`, side = false;
    if (!rewritten) {
      if (commit.parents?.[0] === last) last = commit.sha;
      else if (descends(commits, commit, last)) {
        ref = `compare/${last}...${commit.sha}`;
        last = commit.sha;
      } else side = true;
    }
    const found = name ? source.file(ref, name) : 'untouched';
    if (side) {
      if (found && found !== 'untouched') {
        row.touches = 'file';
        row.path = found.path;
        const text = excerpt(found.patch || '', null);
        if (spent + text.length <= DIFFS_MAX) {
          row.diff = text;
          spent += text.length;
        }
      }
      continue;
    }
    if (found === null) {
      lines = null;
      continue;
    }
    if (found === 'untouched') continue;
    row.touches = 'file';
    row.path = name = found.path;
    if (found.status === 'D') {
      if (lines) {
        row.touches = 'line';
        lines = null;
      }
      name = '';
      continue;
    }
    if (found.patch === undefined) {
      lines = null;
      continue;
    }
    const blocks = blocksOf(found.patch);
    const at: Lines | null = rewritten ? null : lines;
    if (at) {
      if (blocks.some((b) => reaches(b, ...at))) row.touches = 'line';
      lines = moved(blocks, ...at);
      [row.start, row.end] = lines;
    }
    const text = excerpt(found.patch, at);
    if (spent + text.length <= DIFFS_MAX) {
      row.diff = text;
      spent += text.length;
    }
  }
  // The head is past the commits read: one comparison covers the rest.
  const more = since.length > COMMITS_MAX || commits.length >= LISTED_MAX;
  if (!rewritten && !unlisted && more && name && last !== head) {
    const found = source.file(`compare/${last}...${head}`, name);
    if (found === null) lines = null;
    else if (found !== 'untouched') {
      name = found.status === 'D' ? '' : found.path;
      if (found.status === 'D' || found.patch === undefined) lines = null;
      else if (lines) lines = moved(blocksOf(found.patch), ...lines);
    }
  }
  if (rewritten) lines = null;
  return { unlisted, commits: out, history_changed: rewritten, made_at: madeAt, path_now: name, lines, file_comment: whole, old: oldSide, cut };
}

function plainPath(file: string): boolean {
  return file.length > 0 && file.length <= 1000 && !file.startsWith('/') && !file.includes('\\')
    && [...file].every((c) => c.charCodeAt(0) >= 32) && file.split('/').every((part) => !['', '.', '..'].includes(part));
}

function fromGithub(slug: string, head: string, file: string): string[] | null {
  try {
    const quoted = file.split('/').map(encodeURIComponent).join('/');
    const data = JSON.parse(github.gh(['api', `repos/${slug}/contents/${quoted}?ref=${head}`]));
    if (!data || data.type !== 'file' || data.encoding !== 'base64') return null;
    const bytes = Buffer.from(data.content || '', 'base64');
    return bytes.length > FILE_BYTES || bytes.includes(0) ? null : bytes.toString('utf8').split('\n');
  } catch {
    return null;
  }
}

function numbered(lines: string[], first: number, count: number): string[] {
  const out: string[] = [];
  let used = 0;
  for (let number = first; number < Math.min(first + count, lines.length + 1); number++) {
    const text = lines[number - 1]!;
    const row = `${number}| ${text.length <= LINE_CHARS ? text : text.slice(0, LINE_CHARS) + ' [line cut]'}`;
    used += row.length + 1;
    if (used > CODE_MAX) break;
    out.push(row);
  }
  return out;
}

/** [the code around the comment's lines at head, where it was read from] */
function codeNow(slug: string, head: string, file: string, lines: Lines | null, hunkLine: number | null): [string, string] {
  const found = file && plainPath(file) ? fromGithub(slug, head, file) : null;
  if (!found) return ['', 'none'];
  const [first, last] = lines ?? [hunkLine || 1, hunkLine || 1];
  const begin = Math.max(1, first - CODE_AROUND);
  return [numbered(found, begin, last - begin + 1 + CODE_AROUND).join('\n'), 'github'];
}

/** [the thread's first comment, the thread], or null for a comment that is not on this pull request. */
function rootOf(comments: any[], wanted: number): [any, any[]] | null {
  const by = new Map(comments.map((c) => [c.id, c]));
  const one = by.get(wanted);
  if (!one) return null;
  const root = by.get(one.in_reply_to_id) || one;
  return [root, comments.filter((c) => c.id === root.id || c.in_reply_to_id === root.id).sort((a, b) => a.id - b.id)];
}

const shown = (comment: any): Record<string, unknown> => ({
  id: comment.id, node_id: comment.node_id || '', author: comment.user || '', body: gc.stripMarker(comment.body).slice(0, BODY_MAX),
});

const MISSING = { missing: 'That comment is not on this pull request.' };

function replyFacts(msg: Msg): Record<string, unknown> {
  allowed(msg, 'reply_facts');
  const { owner, repo, pr, ids, commits, comments, head, source } = readPull(msg, FACTS_MAX);
  let viewer = '';
  try {
    viewer = gc.readViewer();
  } catch (err) {
    if (!(err instanceof gc.GitHubError)) throw err;
  }
  const facts: Record<string, unknown> = {};
  let used = 0;
  for (const wanted of ids) {
    const at = rootOf(comments, wanted);
    if (!at) {
      facts[String(wanted)] = MISSING;
      continue;
    }
    const [root, thread] = at;
    const { lines, unlisted, ...found } = follow(source, commits, root, head);
    // with the position unknown, only GitHub's own current line says where to read
    const [code, codeFrom] = codeNow(source.slug, head, unlisted && !root.line ? '' : found.path_now, lines,
      root.line || root.original_line);
    const kept = [...thread.slice(0, 1), ...thread.slice(1).slice(-(THREAD_MAX - 1))];
    const [startLine, endLine] = lines ?? [null, null];
    const one = {
      ...found, id: wanted, root_id: root.id, path: root.path || '', line: endLine, start_line: startLine,
      original_line: root.original_line ?? null, diff_hunk: String(root.diff_hunk || '').slice(-DIFF_MAX),
      last_id: thread.at(-1).id, code, code_from: codeFrom, thread: kept.map(shown),
    };
    used += Buffer.byteLength(JSON.stringify(one));
    facts[String(wanted)] = used <= FACTS_BYTES ? one : { missing: 'Too much to read at once. Ask for this one alone.' };
  }
  return { head, viewer, facts, repo: `${owner}/${repo}`, pr };
}

/** A submitted review of the viewer's. One that only holds replies is not counted: GitHub makes one for each reply. */
function isReviewOf(review: any, viewer: string, comments: any[]): boolean {
  if (review.user !== viewer || review.state === 'PENDING' || !isSha(review.commit_id)) return false;
  if (review.body || review.state !== 'COMMENTED') return true;
  const mine = comments.filter((c) => c.review === review.id);
  return mine.length ? mine.some((c) => !c.in_reply_to_id) : true;
}

function sinceCheck(msg: Msg): Record<string, unknown> {
  allowed(msg, 'since_check');
  const { owner, repo, pr, ids, commits, comments, head, source } = readPull(msg, null, 0);
  let viewer: string, reviews: any[];
  try {
    viewer = gc.readViewer();
    reviews = gc.rows(`repos/${owner}/${repo}/pulls/${pr}/reviews`, REVIEWS);
  } catch (err) {
    throw unread(err);
  }
  const at = (r: any): string => String(r.submitted_at || '');
  let review: any = null;
  for (const r of reviews) {
    if (isReviewOf(r, viewer, comments) && (!review || at(r) > at(review))) review = r;
  }
  const order = commits.map((c) => c.sha);
  let outReview: Record<string, unknown> | null = null, pushed: boolean | null = null, fresh: number | null = null;
  if (review) {
    outReview = { sha: review.commit_id, submitted_at: review.submitted_at || '' };
    if (order.includes(review.commit_id)) {
      pushed = false;
      fresh = order.length - 1 - order.indexOf(review.commit_id);
    } else if (order.length < LISTED_MAX) pushed = true;
  }
  const answers: Record<string, unknown> = {};
  for (const wanted of ids) {
    const thread = rootOf(comments, wanted);
    if (!thread) {
      answers[String(wanted)] = MISSING;
      continue;
    }
    const [root, all] = thread;
    const found = follow(source, commits, root, head);
    answers[String(wanted)] = {
      history_changed: found.history_changed, made_at: root.original_commit_id || '', newer_commits: found.commits.length,
      newer_reply: all.some((c) => c.id > wanted && c.user !== viewer),
    };
  }
  return { head, review: outReview, force_pushed: pushed, new_commits: fresh, comments: answers };
}

export const OPS: Ops = { reply_facts: replyFacts, since_check: sinceCheck };
