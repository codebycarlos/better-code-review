// The comments of a pull request the bar counts, and where each one stands. Pure: it reads the `pr_comments` answer
// (or what the page alone says, `partial`) and what you marked, and touches neither the page nor the storage.
// Your pending comments and every submitted conversation. `set` says which of the two the list holds, or both.
type PrrTrackSet = 'pending' | 'address' | 'all';
type PrrTrackStatus = 'open' | 'reply' | 'addressed' | 'resolved' | 'draft' | 'improve' | 'ready';
interface PrrTrackingRow {
  id: number | string; node_id: string; author: string; mine: boolean; pending: boolean; resolved: boolean; thread?: string;
  outdated?: boolean; ai?: unknown; path?: string; line?: number | null; old?: boolean; hunk?: string;
}
interface PrrTrackingData<R extends PrrTrackingRow = PrrTrackingRow> {
  viewer: string | null; author: string | null; state: string; comments: R[]; partial?: boolean; own?: boolean;
  threads?: { id: string; last_mine: boolean; last_other_id: number | string | null }[];
  data: Record<string, { status?: string | null; seen_id?: string | null }>;
}
// `files`: the paths in the order the page shows them, as far as it is known
interface PrrTrackingOptions { wholeDiff?: boolean; files?: string[] }
interface PrrTrackingState { status: PrrTrackStatus | null; done: boolean; newReply: boolean }
// `row` is the comment to go to: the pending comment itself, or the first submitted one of the conversation
interface PrrTrackingItem<R extends PrrTrackingRow = PrrTrackingRow> extends PrrTrackingState { row: R; outdated: boolean }
interface PrrTracking<R extends PrrTrackingRow = PrrTrackingRow> { set: PrrTrackSet | null; items: PrrTrackingItem<R>[]; done: number }
declare var PRR_TRACKING: {
  WORDS: Readonly<Record<PrrTrackStatus | 'newReply', string>>;
  isOwn(data: { viewer: string | null; author: string | null; own?: boolean }): boolean;
  /** the comments of a row's thread, in the order they were read; a comment on no line is alone */
  threadOf<R extends { thread?: string }>(comments: R[], row: R): R[];
  isNote(data: PrrTrackingData, thread: PrrTrackingRow[]): boolean;
  stateOf(data: PrrTrackingData, row: PrrTrackingRow): PrrTrackingState;
  track<R extends PrrTrackingRow>(data: PrrTrackingData<R>, options?: PrrTrackingOptions): PrrTracking<R>;
  /** a comment's line as the new file counts it */
  lineIn(row: PrrTrackingRow): number;
};
(function (root: typeof globalThis) {
  'use strict';
  const WORDS = { open: 'To address', reply: 'To reply', addressed: 'Addressed', resolved: 'Resolved', draft: 'Draft', improve: 'Needs editing', ready: 'Ready', newReply: 'New reply' };
  // these post reports, not review comments
  const BOTS = /^(github-actions|vercel|netlify|codecov|codecov-commenter|linear|sonarcloud|dependabot|renovate|changeset-bot)(\[bot\])?$/i;

  // GitHub's own answer, or the names when there is none. Two empty names are two unknown people, not the same one.
  const isOwn = (data: { viewer: string | null; author: string | null; own?: boolean }) =>
    (typeof data.own === 'boolean' ? data.own : !!data.viewer && data.viewer === data.author);

  // sorted into threads once for each list read, not once a comment
  const sorted = new WeakMap<object, { size: number; threads: Map<string, unknown[]> }>();
  function threadsOf<R extends { thread?: string }>(comments: R[]) {
    const had = sorted.get(comments);
    if (had && had.size === comments.length) return had.threads as Map<string, R[]>;
    const threads = new Map<string, R[]>();
    comments.forEach((r) => {
      if (!r.thread) return;
      const thread = threads.get(r.thread);
      if (thread) thread.push(r); else threads.set(r.thread, [r]);
    });
    sorted.set(comments, { size: comments.length, threads });
    return threads;
  }
  const threadOf = <R extends { thread?: string }>(comments: R[], row: R) => (row.thread ? threadsOf(comments).get(row.thread) || [] : [row]);

  // Who spoke last and the newest comment by someone else. The helper's own row knows the end of a very long conversation,
  // which the comments leave out. Pending comments do not count: nobody else can see them.
  function talkOf(data: PrrTrackingData, thread: PrrTrackingRow[]) {
    const id = thread[0]!.thread, known = id ? (data.threads || []).find((t) => t.id === id) : null;
    if (known) return { lastMine: known.last_mine, other: known.last_other_id || null };
    const sent = thread.filter((r) => !r.pending), others = sent.filter((r) => !r.mine);
    return { lastMine: !!sent.length && sent[sent.length - 1]!.mine, other: others.length ? others[others.length - 1]!.id : null };
  }

  // Where one comment stands. A pending comment is a draft until you say otherwise: nothing is stored for that. A submitted one shares its conversation's.
  function stateIn(data: PrrTrackingData, row: PrrTrackingRow, thread: PrrTrackingRow[]): PrrTrackingState {
    const markOf = (r: PrrTrackingRow) => data.data[r.node_id] || {}, marks = thread.map(markOf);
    if (row.pending) {
      // each pending comment of yours has its own. Another's pending one may be kept anywhere in the thread
      const mark = (row.mine ? [row] : [row].concat(thread.filter((r) => r.pending || !r.mine))).map(markOf).find((m) => m.status === 'improve' || m.status === 'ready');
      return { status: mark ? mark.status as PrrTrackStatus : 'draft', done: mark?.status === 'ready', newReply: false };
    }
    if (row.resolved) return { status: 'resolved', done: true, newReply: false };
    const mark = marks.find((m) => m.status === 'addressed');
    const { lastMine, other } = talkOf(data, thread);
    // a reply since you marked it keeps the status and puts it back with what is still to do
    if (mark) {
      const newer = !lastMine && root.PRR_MARKS.newReply(mark, [{ id: other }]);
      return { status: 'addressed', done: !newer, newReply: newer };
    }
    if (marks.some((m) => m.status === 'reply')) return { status: 'reply', done: false, newReply: false };
    return { status: 'open', done: false, newReply: false };
  }
  const stateOf = (data: PrrTrackingData, row: PrrTrackingRow) => stateIn(data, row, threadOf(data.comments, row));

  // On your own pull request, a note to yourself that nobody answered is nothing to address. An AI review's comment is.
  const isNote = (data: PrrTrackingData, thread: PrrTrackingRow[]) => isOwn(data) && !thread.some((r) => !r.pending && (!r.mine || r.ai));

  // A comment's line as the new file counts. One on a removed line has the old file's number: its hunk says which new line
  // comes next, and it stands just before that one. 0 is a comment on the whole file, above every line.
  function lineIn(row: PrrTrackingRow) {
    const line = row.line || 0, [head, ...code] = (row.hunk || '').split('\n');
    const from = row.old && line ? /^@@ -\d+(?:,\d+)? \+(\d+)/.exec(head!) : null;
    if (!from) return line;
    const next = Number(from[1]) + code.filter((text) => !/^[-\\]/.test(text)).length;
    return code.length && !code[code.length - 1]!.startsWith('-') ? next - 1 : next - 0.5;
  }

  // As the page shows them: by file, then down the file, then the conversation started first. Files not in `files` come
  // after it, by name. What was read from the page alone is in its order already.
  function inOrder<R extends PrrTrackingRow>(data: PrrTrackingData<R>, items: PrrTrackingItem<R>[], files: string[] = []) {
    if (data.partial) return items;
    const places = new Map(files.map((path, i) => [path, i]));
    const spots = new Map(items.map((one) => {
      const { row } = one, path = row.path || '';
      return [one, { path, file: places.get(path) ?? (path ? files.length : files.length + 1), at: lineIn(row), line: row.line || 0,
        started: Number(threadOf(data.comments, row)[0]?.id) || 0, id: Number(row.id) || 0 }];
    }));
    return items.sort((one, two) => {
      const a = spots.get(one)!, b = spots.get(two)!;
      return a.file - b.file || (a.path === b.path ? 0 : a.path < b.path ? -1 : 1) || a.at - b.at || a.line - b.line || a.started - b.started || a.id - b.id;
    });
  }

  // `wholeDiff: false` is a page showing only some commits.
  function track<R extends PrrTrackingRow>(data: PrrTrackingData<R>, options: PrrTrackingOptions = {}): PrrTracking<R> {
    const pending: PrrTrackingItem<R>[] = [], sent: PrrTrackingItem<R>[] = [];
    const threads = threadsOf(data.comments);
    const item = (row: R, thread: R[]) => ({ row, outdated: !!row.outdated, ...stateIn(data, row, thread) });
    data.comments.forEach((r) => { if (r.pending && r.mine) pending.push(item(r, r.thread ? threads.get(r.thread)! : [r])); });
    // the page alone does not say which conversations are resolved, or that it shows them all
    if (!data.partial && data.viewer && data.state === 'open' && options.wholeDiff !== false) {
      threads.forEach((thread) => {
        const first = thread.find((r) => !r.pending);
        if (!first || thread.every((r) => r.pending || BOTS.test(r.author)) || isNote(data, thread)) return;
        sent.push(item(first, thread));
      });
    }
    const set: PrrTrackSet | null = pending.length && sent.length ? 'all' : pending.length ? 'pending' : sent.length ? 'address' : null;
    const items = inOrder(data, pending.concat(sent), options.files);
    return { set, items, done: items.filter((one) => one.done).length };
  }

  root.PRR_TRACKING = { WORDS, isOwn, isNote, threadOf, stateOf, track, lineIn };
})(self);
