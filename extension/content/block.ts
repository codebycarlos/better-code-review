// What the extension draws on every review comment of the page: its number, the AI review label, the convention, Copy prompt and Set status.
// The comments come from the page; who wrote each one, whether it is pending or resolved, and what was marked
// on it come from the helper, which reads GitHub. With no helper the page's own comments are still enough for Copy prompt.
// Improve with AI is content/ai.js, which this draws into the block.
type PrrPageComment = ReturnType<Prr['anchors']['comments']['all']>[number];
type PrrKind = 'pending' | 'waiting' | 'posted' | 'quiet' | 'earlier';
interface PrrBlockRow {
  id: number | string; node_id: string; author: string; mine: boolean; pending: boolean; body: string; ai: unknown; thread: string; resolved: boolean;
  path: string; line: number | null; old?: boolean; earlier?: boolean; hunk?: string; review?: string; finding?: string;
  number?: number;     // missing with an older helper, or none
}
// one conversation, as the helper reads it (CONTRACT.md, Conversations)
interface PrrThreadRow {
  id: string; resolved: boolean; outdated: boolean; pending: boolean; started_mine: boolean; authors: string[];
  last_id: number | null; last_mine: boolean; last_other_id: number | null;
}
interface PrrBlockData {
  threads?: PrrThreadRow[]; own?: boolean;   // missing with an older helper, or none
  viewer: string | null; author: string | null; state: string; comments: PrrBlockRow[]; data: Record<string, PrrKeptShown>; ai?: string;
  partial?: boolean; unread?: boolean; alone?: boolean; loading?: boolean;
}
interface PrrBlockReply extends Partial<Omit<PrrBlockData, 'ai'>>, PrrKeptShown {
  ok: boolean; detail?: string; unavailable?: unknown; last?: PrrBlockData | null; pending?: number; facts?: PrrFacts; message?: string; head?: string; sent?: boolean; url?: string; conflict?: unknown;
}
type PrrFit = Generator<'read' | 'write', void, void>;     // each yield says what the next step does; the first one reads
interface PrrOnPage { id: string; nodeId: string; issue: boolean; container: HTMLElement; bodyEl: HTMLElement | null; comment: PrrPageComment }
interface PrrBlockFinding { id: string; convention?: string; convention_text?: string; convention_url?: string; convention_source?: string }
interface PrrReviewSet { ok?: boolean; state?: string; stale?: boolean; review?: { key?: string; matches_head?: boolean } | null; findings?: PrrBlockFinding[]; older?: PrrReviewSet[] }
interface PrrDrawn { node: HTMLElement; root: ShadowRoot; label: HTMLElement | null; said: HTMLElement; empty: boolean; signature: string; pops?: HTMLElement | null; result?: HTMLElement | null }
interface PrrBar { node: HTMLElement; root: ShadowRoot; card: Element; signature: string; pops?: HTMLElement | null; id: string; offers: boolean; p?: PrrOnPage; fitted?: string }
// before: ours goes into GitHub's own row, ahead of this. under: below GitHub's reply input, in its box
interface PrrBarSpot { after: Element; before?: Element; under?: boolean; row?: Element; resolve?: Element; cancelled?: boolean }
// where our block goes, and the space beside it when GitHub pads the text itself
interface PrrBlockSpot { after: Element; left: string | null; right: string | null }
interface PrrHit { comment: PrrPageComment; row: PrrBlockRow; finding: { id: string } }
interface PrrMenuAction { key: string; label: string; run(): void }
interface Prr {
  agentName?: string;
  actions: { items(hit: PrrHit): PrrMenuAction[] };
  block: {
    ask(op: string, fields: object): Promise<PrrBlockReply>;
    onPage(): PrrOnPage[];
    kinds(data: PrrBlockData): Map<string, PrrKind>;
    linkTo(ctx: PrrPageCtx, row: { id: number | string; thread?: unknown }): string;
    copy(ctx: PrrPageCtx, kind: PrrPromptKind, pick: (data: PrrBlockData) => PrrBlockRow[], points?: PrrPromptComment[]): Promise<boolean>;
    copyMarked(ctx: PrrPageCtx, plan: (data: PrrBlockData) => { row: PrrBlockRow; action: PrrAction }[], points: PrrPromptComment[]): Promise<boolean>;
    toAddress(data: PrrBlockData): PrrBlockRow[];
    waiting(data: PrrBlockData): PrrBlockRow[];
    /** The waiting ones you have no pending reply in */
    toDraft(data: PrrBlockData): PrrBlockRow[];
    statusOf(data: { comments: { node_id: string; thread?: string }[]; data: Record<string, PrrKeptShown> }, row: { node_id: string; thread?: string }): PrrStatusName | null;
    save(ctx: PrrPageCtx, row: { node_id: string }, fields: object): Promise<boolean>;
    saveStatus(ctx: PrrPageCtx, row: PrrBlockRow, status: PrrStatusName | null): Promise<unknown>;
    redraw(): void;
    redrawBar(): void;
    kept(comments: Record<string, { request?: string }>): void;
    focusBack(commentId: string, name: string): void;
    apply(ctx: PrrPageCtx): Promise<{ comments: number; blocks: number; loading?: boolean }>;
    hit(node: Node): PrrHit | null;
    state(): { reviewed: boolean; current: boolean; data: PrrBlockData | null };
    ctx(): PrrPageCtx | null;
    on(ctx: PrrPageCtx): boolean;
    refresh(): Promise<PrrBlockData | null>;
    reviewEnded(): Promise<PrrBlockData | null>;
    remove(): void;
    reset(): void;
  };
}
(function (PRR) {
  'use strict';
  if (PRR.block) return;
  const A = PRR.anchors, C = A.comments, UI = self.PRRUI;
  const { el } = UI.kit;
  const B = (PRR.block = {} as Prr['block']);
  const KEEP_MS = 60000, AGAIN_MS = 10000;
  const RETRY_MS = 10000;
  const BOTS = /^(github-actions|vercel|netlify|codecov|codecov-commenter|linear|sonarcloud|dependabot|renovate|changeset-bot)(\[bot\])?$/i;
  const ISSUE = '[id^="issuecomment-"]';

  let held: { key: string; at: number; data: PrrBlockData | null } = { key: '', at: 0, data: null }, reading: Promise<PrrBlockData> | null = null, turn = 0, findings = new Map<string, PrrBlockFinding>(), reviewKey = '', reviewed = false, current = false, retry: ReturnType<typeof setTimeout> | number = 0, failures = 0, editor = 'editor';
  const saves = new Map<string, { at: number; value: PrrKeptShown }>();     // node id -> what was last saved on it, and when in the count of saves
  let saved = 0;
  let early: { key: string; data: PrrBlockData | null } = { key: '', data: null };   // what is drawn until the first read lands
  const drawn = new Map<string, PrrDrawn>();     // block key -> { node, signature }
  const bars = new Map<Element, PrrBar>();      // thread card -> the one row of buttons for that thread
  const unmatched = new Set<string>();     // page comments a fresh read did not know either
  let stuck = false;        // the helper cannot read comments at all until it is updated, so asking again soon is no use
  let owed = false;         // a read waits until somebody looks at the tab
  let seeking = false;       // the comments are being read again for one the last read did not know
  const SYNC_MS = 15000;
  let synced = '', syncTimer: ReturnType<typeof setTimeout> | number = 0;
  const vanished = new Map<string, number>();  // node id -> when its going from the page last had the comments read again

  const keyOf = (ctx: PrrPageCtx) => ctx.owner + '/' + ctx.repo + '#' + ctx.pr;
  // for work that waited: is the pull request it began on still the one in the tab
  B.on = (ctx) => { const now = A.pageContext(); return !!last.ctx && keyOf(last.ctx) === keyOf(ctx) && (now ? keyOf(now) === keyOf(ctx) : !away); };
  B.ask = async function (op: string, fields: object): Promise<PrrBlockReply> {
    try {
      const reply = await self.PRR_SWITCH.send({ v: PRR.contract.version, type: PRR.contract.message.ROW_OP, op, fields });
      return reply || { ok: false, state: 'host-error' };
    } catch (e) { return { ok: false, state: 'host-error', detail: /context invalidated/i.test(String(e)) ? 'The extension was reloaded.' : '' }; }
  };

  // ---- the page's own comments --------------------------------------------------------------------------------------------------

  const login = () => { const m = document.querySelector('meta[name="user-login"]'); return m ? m.getAttribute('content') : ''; };
  function authorOf(node: Element) {
    const link = node.querySelector('.timeline-comment-header a.author, a.author, [data-testid="author-link"], [data-testid="comment-header"] a[data-hovercard-url^="/users/"], [data-testid="comment-header"] a');
    return link ? (link.textContent || '').trim() : '';
  }

  // Every comment GitHub has drawn, in page order: { key, id, nodeId, issue, container, bodyEl, after, comment }.
  B.onPage = function (): PrrOnPage[] {
    const found: PrrOnPage[] = C.all().filter((c) => C.surface(c) !== 'panel').map((c) => ({ id: String(c.id || ''), nodeId: c.nodeId || '', issue: false, container: c.container, bodyEl: c.bodyEl, comment: c }));
    document.querySelectorAll<HTMLElement>(ISSUE).forEach((node) => {
      const id = /^issuecomment-(\d+)$/.exec(node.id);
      const bodyEl = id && node.querySelector<HTMLElement>('.js-comment-body');
      if (bodyEl) found.push({ id: id![1]!, nodeId: '', issue: true, container: node, bodyEl, comment: { id: id![1]!, nodeId: '', flavour: 'classic', container: node, bodyEl, insertAfter: bodyEl } as PrrPageComment });
    });
    found.sort((a, b) => (a.container.compareDocumentPosition(b.container) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
    // while the React page's comment is edited its drawn text is gone, and the text box stands for it
    return found.filter((p) => p.bodyEl || C.rawField(p.comment));
  };

  const CARD = 'review-thread-collapsible, .js-resolvable-timeline-thread-container, [data-testid="review-thread"]';
  // What the page alone says, for when the helper cannot be asked.
  function fromPage(pages: PrrOnPage[]): PrrBlockData {
    const me = login();
    const threads = new Map<Element, string>();
    const comments = pages.map((p, at) => {
      const card = p.issue ? null : p.container.closest(CARD);
      if (card && !threads.has(card)) threads.set(card, 'page-' + (p.nodeId || p.id || at));     // by its first comment: a place on the page moves when another thread is added
      const pending = !p.issue && C.isPending(p.comment);
      const author = (pending ? me : authorOf(p.container)) as string;
      const line = p.issue ? null : C.lineOf(p.comment);
      return { id: Number(p.id) || p.id, node_id: p.nodeId || p.id, author, mine: pending || (!!me && author === me), pending, body: C.drawnText(p.comment).trim(),
        ai: false, thread: p.issue ? '' : threads.get(card!) || 'page-' + (p.nodeId || p.id || at), resolved: !!A.resolve.state(cardOf(p))?.resolved, path: p.issue ? '' : C.pathOf(p.comment) || '', line: typeof line === 'number' ? line : (line && (line as { line?: number }).line) || null };
    });
    const author = document.querySelector('.gh-header-meta .author, [data-testid="issue-pr-title-metadata"] a');
    return { viewer: me, author: author ? author.textContent!.trim() : '', state: A.unfinished.closed() ? 'closed' : 'open', comments, data: {}, partial: true };
  }

  // a failed read is tried again soon, and after each further failure a little later
  const recent = (key: string) => held.key === key && (stuck || Date.now() - held.at < (held.data!.unread ? Math.min(KEEP_MS, RETRY_MS * failures) : KEEP_MS));
  async function read(ctx: PrrPageCtx, fresh: boolean): Promise<PrrBlockData> {
    const key = keyOf(ctx);
    if (!fresh && recent(key)) return held.data!;
    const mine = turn;
    if (reading) {
      if (!fresh) return reading;
      // one already on its way may have been asked before the change this read is for
      const earlier = reading, data = await earlier.catch(() => null);
      if (mine !== turn) return data!;
      if (reading === earlier) reading = null;
      return reading || read(ctx, true);
    }
    const before = saved;
    const asked = (async () => {
      const reply = await B.ask(PRR.contract.op.PR_COMMENTS, { owner: ctx.owner, repo: ctx.repo, pr: ctx.pr });
      let data: PrrBlockData | null = reply.ok && !reply.unavailable ? reply as PrrBlockData : null;
      // a failed read keeps what was read before: an empty page reading would look like lost marks
      const got = !!data;
      if (!got && held.key === key && !held.data!.partial) data = Object.assign({}, held.data);
      else if (!got) data = Object.assign(fromPage(B.onPage()), { data: reply.data || {} });
      // either way not every comment was read, and the page says so. With no helper that is how it always is.
      data!.unread = !got && reply.state !== 'host-missing';
      data!.alone = reply.state === 'host-missing';
      // saved while this was on its way: GitHub's answer may be the older one
      saves.forEach((s, node) => { if (s.at > before) data!.data[node] = Object.assign({}, data!.data[node], s.value); });
      // asked before a reset: it is not kept
      if (mine !== turn) return data!;
      const first = held.key !== key;
      held = { key, at: Date.now(), data };
      if (last.ctx && keyOf(last.ctx) === key) last.data = data;
      clearTimeout(retry);
      failures = data!.unread ? failures + 1 : 0;
      stuck = !got && self.PRR_CONTRACT.OUTDATED.includes(reply.state!);
      if (data!.unread && !stuck) retry = setTimeout(() => { if (mine === turn && !away) whenSeen(ctx); }, Math.min(KEEP_MS, RETRY_MS * failures));
      // the comments are drawn now; the saved review adds its convention boxes when it lands
      if (got) {
        if (first) PRR.loop.schedule();
        await loadReview(ctx, data!, mine);
        if (first && mine === turn) PRR.loop.schedule();
      }
      return data!;
    })();
    reading = asked;
    try { return await asked; } finally { if (reading === asked) reading = null; }
  }

  // Reads without holding up the drawing: the loop draws again when the answer is in.
  function refreshLater(ctx: PrrPageCtx, fresh: boolean) {
    const mine = turn;
    read(ctx, fresh).then(() => { if (mine === turn) PRR.loop.schedule(); }, () => {});
  }
  // a tab nobody looks at asks GitHub for nothing: it is read once they come back
  function whenSeen(ctx: PrrPageCtx, fresh = true) {
    owed = document.hidden;
    if (!owed) refreshLater(ctx, fresh);
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden || away || !last.ctx || PRR.isOff()) return;
    if (owed || (stuck && Date.now() - held.at > RETRY_MS)) whenSeen(last.ctx);
  });

  // Before the first read: what the service worker last read, else the page's own comments that name their GitHub id (a note
  // or status saved on any other could not be found again). What you kept comes from the browser's storage either way.
  async function firstDraw(ctx: PrrPageCtx): Promise<PrrBlockData> {
    const reply = await B.ask(PRR.contract.op.PR_COMMENTS, { owner: ctx.owner, repo: ctx.repo, pr: ctx.pr, cached: true });
    const before = reply.ok && reply.last && reply.last.viewer === login() ? reply.last : null;
    let data = before;
    if (!data) {
      data = fromPage(B.onPage().filter((p) => p.nodeId));
    }
    return Object.assign({}, data, { data: (reply.ok && reply.data) || {}, loading: true });
  }

  // A saved review adds only the convention box.
  async function loadReview(ctx: PrrPageCtx, data: PrrBlockData, mine: number) {
    const keys = Array.from(new Set(data.comments.map((r) => r.review).filter(Boolean))).sort();
    const wanted = keyOf(ctx) + ' ' + keys.join(' ');
    if (wanted === reviewKey) return;
    let reply: PrrReviewSet | null = null;
    try {
      reply = await self.PRR_SWITCH.send({ v: PRR.contract.version, type: PRR.contract.message.LOAD, owner: ctx.owner, repo: ctx.repo, pr: ctx.pr, head: A.head(), keys });
    } catch (e) { reply = null; }
    // another pull request is open by now
    if (mine !== turn) return;
    // a load that failed keeps what was shown and is asked again with the next read
    if (!reply || (!reply.ok && reply.state !== 'no-review')) return;
    reviewKey = wanted;
    reviewed = !!reply.ok;
    current = reviewed && !reply.stale && !(reply.review && reply.review.matches_head === false);
    findings = new Map();
    if (!reviewed) return;
    [reply as PrrReviewSet].concat(reply.older || []).forEach((set) => (set.findings || []).forEach((f) => findings.set((set.review && set.review.key ? set.review.key : '') + '\n' + f.id, f)));
  }
  function findingOf(row: PrrBlockRow) {
    if (!row.ai) return null;
    const exact = findings.get((row.review || '') + '\n' + row.finding);
    return exact || null;
  }
  function conventionOf(row: PrrBlockRow) {
    const f = findingOf(row);
    const title = f && f.convention;
    if (!title) return null;
    const text = f.convention_text || '';
    return { title, text: text.trim() === title.trim() ? '' : text, url: f.convention_url || '', source: f.convention_source || '' };
  }

  // ---- what each comment is -----------------------------------------------------------------------------------------------------

  // Node id -> 'pending' | 'waiting' | 'posted' | 'quiet' | 'earlier'. Comments without a line count as one thread.
  B.kinds = function (data: PrrBlockData) {
    const threads = new Map<string, PrrBlockRow[]>();
    data.comments.forEach((r) => { const k = r.thread || ''; if (!threads.has(k)) threads.set(k, []); threads.get(k)!.push(r); });
    const kinds = new Map<string, PrrKind>();
    threads.forEach((rows, thread) => {
      const posted = rows.filter((r) => !r.pending);
      const lastMine = posted.map((r) => r.mine).lastIndexOf(true);
      rows.forEach((r) => {
        if (r.pending) { kinds.set(r.node_id, r.mine ? 'pending' : 'quiet'); return; }
        const at = posted.indexOf(r);
        const waits = !r.mine && !BOTS.test(r.author) && data.state === 'open' && !r.resolved;
        if (!thread) kinds.set(r.node_id, r.mine ? 'posted' : waits && at > lastMine ? 'waiting' : 'quiet');
        else if (at !== posted.length - 1) kinds.set(r.node_id, 'earlier');
        else kinds.set(r.node_id, r.mine ? 'posted' : waits ? 'waiting' : 'quiet');
      });
    });
    return kinds;
  };
  const own = (data: PrrBlockData) => self.PRR_TRACKING.isOwn(data);

  function match(data: PrrBlockData, p: PrrOnPage) {
    return data.comments.find((r) => (p.nodeId && r.node_id === p.nodeId) || (String(r.id) === p.id && !r.path === p.issue)) ||
      data.comments.find((r) => String(r.id) === p.id) || null;
  }

  // ---- Copy prompt --------------------------------------------------------------------------------------------------------------

  // A thread's status may be saved on another of its comments, so every reader of a comment's status asks here
  const threadOf = <R extends { thread?: string }>(data: { comments: R[] }, row: R) => self.PRR_TRACKING.threadOf(data.comments, row);
  B.statusOf = (data, row) => {
    const { status } = self.PRR_TRACKING.stateOf(data as PrrTrackingData, row as PrrTrackingRow);
    return status === 'improve' || status === 'ready' || status === 'addressed' || status === 'reply' ? status : null;     // a draft is nothing saved
  };

  function entry(data: PrrBlockData, row: PrrBlockRow, whole: boolean) {
    const thread = threadOf(data, row);
    // the thread is told in its own order; `at` is the comment the prompt is about when that is a reply
    const first = thread[0]!;
    const rest = thread.filter((r) => r !== first && !(r.pending && !r.mine));
    const reply = !whole && row !== first;
    const convention = conventionOf(first);
    // what you said should change, on each annotated pending comment of yours
    const wish = (r: PrrBlockRow) => requested(data, r.node_id);
    return { id: reply ? row.id : first.id, annotations: wish(first), mine: !!first.mine, path: first.path, line: first.line, old: first.old, earlier: first.earlier, author: first.author, body: first.body || '',
      replies: rest.map((r) => ({ author: r.author, body: r.body || '', about: reply && r === row, pending: r.pending, annotations: wish(r) })), about: reply, convention: convention ? convention.title : '' };
  }
  // Several comments to address, reply to or edit go in the bulk prompt, under a heading for the action.
  function promptText(ctx: PrrPageCtx, data: PrrBlockData, kind: PrrPromptKind, rows: PrrBlockRow[], prompts?: Record<string, string>, points: PrrPromptComment[] = []) {
    if (!rows.length && !points.length) throw new Error('nothing to copy');
    const whole = kind === 'address' || kind === 'draft-reply' || kind === 'explain';
    const bulk = rows.length > 1 && (kind === 'address' || kind === 'draft-reply' || kind === 'reword');
    return self.PRR_PROMPTS.build(bulk ? 'bulk-marked' : kind, { repo: ctx.owner + '/' + ctx.repo, pr: ctx.pr, comments: rows.map((r) => {
      const c: PrrPromptComment = Object.assign(entry(data, r, whole), bulk ? { action: kind as PrrAction } : {});
      return c.body ? c : Object.assign(c, { body: '(The text of this comment was not loaded.)' });
    }).concat(points) }, prompts);
  }
  // The write starts inside the click, so the text may still be on its way.
  async function write(ctx: PrrPageCtx, make: (data: PrrBlockData, prompts: Record<string, string>) => string) {
    const text = Promise.all([read(ctx, true), self.PRR_SETTINGS.read()]).then(([data, held]) => make(data, held.prompts));
    const plain = async () => navigator.clipboard.writeText(await text);
    try {
      if (window.ClipboardItem && navigator.clipboard.write) {
        const blob = text.then((t) => new Blob([t], { type: 'text/plain' }));
        try { await navigator.clipboard.write([new ClipboardItem({ 'text/plain': blob })]); } catch (e) { await plain(); }
      } else await plain();
      return true;
    } catch (e) { return false; }
  }
  // `pick` names the rows from a fresh read.
  B.copy = (ctx: PrrPageCtx, kind: PrrPromptKind, pick: (data: PrrBlockData) => PrrBlockRow[], points?: PrrPromptComment[]) => write(ctx, (data, prompts) => promptText(ctx, data, kind, pick(data), prompts, points));
  // One prompt for every marked comment, a section for each action, the summary points still to address among them.
  B.copyMarked = (ctx: PrrPageCtx, plan: (data: PrrBlockData) => { row: PrrBlockRow; action: PrrAction }[], points: PrrPromptComment[]) => write(ctx, (data, prompts) => {
    const comments = plan(data).map(({ row, action }) => {
      const c: PrrPromptComment = Object.assign(entry(data, row, action !== 'reword'), { action });
      return c.body ? c : Object.assign(c, { body: '(The text of this comment was not loaded.)' });
    }).concat(points.map((point) => Object.assign({ action: 'address' as PrrAction }, point)));
    if (!comments.length) throw new Error('nothing to copy');
    return self.PRR_PROMPTS.build('bulk-marked', { repo: ctx.owner + '/' + ctx.repo, pr: ctx.pr, comments }, prompts);
  });
  // Your own pull request: every submitted conversation still open, one a thread, and the general comments waiting for you.
  // Addressed and Resolved are left out, and so are your pending comments: Copy prompt has a group of their own for them.
  B.toAddress = (data: PrrBlockData) => {
    const kinds = B.kinds(data), taken = new Set<string>();
    const people = new Set(data.comments.filter((r) => !r.pending && !BOTS.test(r.author)).map((r) => r.thread));     // not only a status bot's report
    return data.comments.filter((r) => {
      if (!r.thread) return kinds.get(r.node_id) === 'waiting';
      if (r.pending || taken.has(r.thread) || data.state !== 'open' || !people.has(r.thread) || self.PRR_TRACKING.stateOf(data, r).done
        || self.PRR_TRACKING.isNote(data as PrrTrackingData, self.PRR_TRACKING.threadOf(data.comments, r) as PrrTrackingRow[])) return false;
      taken.add(r.thread);
      return true;
    });
  };
  B.waiting = (data: PrrBlockData) => { const kinds = B.kinds(data); return data.comments.filter((r) => kinds.get(r.node_id) === 'waiting'); };
  // A conversation you have a pending reply in needs no other reply. It is still to address.
  B.toDraft = (data: PrrBlockData) => {
    const answered = new Set(data.comments.filter((r) => r.pending && r.mine && r.thread).map((r) => r.thread));
    return B.waiting(data).filter((r) => !answered.has(r.thread));
  };

  // ---- the block ----------------------------------------------------------------------------------------------------------------

  // Keeps the helper's shared copy and this browser level while the pull request is open and looked at.
  async function sync() {
    clearTimeout(syncTimer);
    const ctx = last.ctx, mine = turn;
    if (!ctx) return;
    if (!document.hidden && !away && !PRR.isOff() && held.data && !held.data.partial) {
      const reply = await B.ask(PRR.contract.op.SYNC_PULL, { owner: ctx.owner, repo: ctx.repo, pr: ctx.pr }) as PrrBlockReply & { changed?: boolean };
      if (mine !== turn) return;
      if (reply.ok && reply.changed) {
        await B.refresh();
        if (mine !== turn) return;
        PRR.loop.schedule();
      }
    }
    clearTimeout(syncTimer);
    syncTimer = setTimeout(sync, SYNC_MS);
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && synced) sync(); });

  async function save(ctx: PrrPageCtx, row: { node_id: string }, fields: object) {
    const reply = await B.ask(PRR.contract.op.COMMENT_SAVE, Object.assign({ owner: ctx.owner, repo: ctx.repo, pr: ctx.pr, node_id: row.node_id }, fields));
    if (reply.ok && (reply as { conflict?: string }).conflict === undefined) {
      const value: PrrKeptShown = Object.assign({}, saves.get(row.node_id)?.value, { status: reply.status || undefined, seen_id: reply.seen_id || undefined, suggestion: reply.suggestion || undefined, ai: reply.ai || undefined, request: reply.request || undefined });
      // the reply does not carry these two: they are as sent, and left alone when not sent
      const sent = fields as Record<string, unknown>;
      ['job', 'explain'].forEach((name) => { if (sent[name] !== undefined) (value as Record<string, unknown>)[name] = sent[name] || undefined; });
      // before the first read lands, what is drawn is the early data
      [held.data, last.data, early.data].forEach((data) => { if (data) data.data[row.node_id] = Object.assign({}, data.data[row.node_id], value); });
      saves.set(row.node_id, { at: ++saved, value });
    }
    return reply;
  }
  B.save = async (ctx: PrrPageCtx, row: { node_id: string }, fields: object) => (await save(ctx, row, fields)).ok;
  const EDITOR = self.PRR_EDITOR;
  // Asks for the editor the first time. The helper finds your copy of the repository, so nothing is typed.
  async function openInEditor(ctx: PrrPageCtx, row: PrrBlockRow, opener: HTMLElement | null, host: (said: PrrNoticeData, links?: HTMLAnchorElement[]) => void) {
    try {
      let settings = await self.PRR_SETTINGS.read();
      if (EDITOR.missing(settings)) {
        const chosen = await UI.editorSetup.ask({ editor: settings.editor, link: settings.link, opener });
        if (!chosen) return;
        await self.PRR_SETTINGS.write(chosen);
        settings = await self.PRR_SETTINGS.read();
        editor = EDITOR.nameOf(settings.editor);
        B.redraw();
      }
      const repo = ctx.owner + '/' + ctx.repo;
      const slow = setTimeout(() => host({ tone: 'muted', text: 'Looking for your copy of ' + repo + '\u2026' }), 400);
      const reply = await B.ask(PRR.contract.op.FIND_CHECKOUTS, { owner: ctx.owner, repo: ctx.repo, pr: ctx.pr }) as PrrBlockReply & { folders?: string[] };
      clearTimeout(slow);
      if (!reply.ok) { host({ tone: 'error', text: UI.errors.words(reply) }); return; }
      const folders = reply.folders || [];
      if (!folders.length) { host({ tone: 'warning', text: 'No copy of ' + repo + ' was found in your home folder. Clone it, then try again.' }); return; }
      // a removed line is numbered in the old file: its hunk says which line of the new one to open
      const line = !row.old ? row.line : row.hunk ? Math.ceil(self.PRR_TRACKING.lineIn(row as PrrTrackingRow)) : null;
      const url = (folder: string) => EDITOR.build({ editor: settings.editor, link: settings.link, folder, path: row.path, line });
      if (folders.length > 1) {
        host({ tone: 'muted', text: 'You have ' + folders.length + ' copies of ' + repo + '. Open the file in:' }, folders.map((folder) => el('a', { href: url(folder) }, folder)));
        return;
      }
      const link = el('a', { href: url(folders[0]!) }, 'Open again');
      host({ tone: 'success', text: 'Opening in ' + EDITOR.nameOf(settings.editor) + '.' }, [link]);
      link.click();
    } catch (e) { host({ tone: 'error', text: (e as Error).message }); }
  }

  // the same address as GitHub's own Copy link, on the Conversation tab, which draws every comment
  B.linkTo = (ctx, row) => 'https://github.com/' + ctx.owner + '/' + ctx.repo + '/pull/' + ctx.pr + '#' + (row.thread ? 'discussion_r' : 'issuecomment-') + row.id;

  // what the buttons for a comment are drawn from
  function viewOf(data: PrrBlockData, row: PrrBlockRow, kind: PrrKind) {
    const view: PrrCommentData = { kind: kind === 'earlier' ? 'quiet' : kind, aiReview: !!row.ai, number: row.number, convention: conventionOf(row), status: B.statusOf(data, row),
      ownPullRequest: own(data), others: !threadOf(data, row)[0]!.mine, file: !!row.path, place: row.path ? row.path + ((row.line as number) > 0 ? ' line ' + row.line : '') : '', editor: editor || 'editor' };
    if (kind === 'earlier') view.aiReview = false;
    if (PRR.reply) Object.assign(view, PRR.reply.footer(row));
    view.agent = PRR.agentName || '';
    view.canAgent = !!(PRR.agent && PRR.reply.flags().check);
    if (view.canAgent) view.check = true;
    view.agentBusy = !!((PRR.agent && PRR.agent.busy(row.node_id)) || (PRR.reply && PRR.reply.busy(row.node_id)));
    view.addressing = !!(PRR.agent && PRR.agent.addressing());
    view.replying = !!row.pending && threadOf(data, row)[0] !== row;
    offerImprove(view, data, row);
    return view;
  }
  // Improve with AI shows once a pending comment of yours has annotations, and rewrites it by them
  function offerImprove(view: PrrCommentData, data: PrrBlockData, row: PrrBlockRow) {
    view.improve = !!(PRR.ai && PRR.ai.flags().improve && row.pending && row.mine);
  }
  // the status leads the one row of buttons
  function oneRow(footer: ReturnType<typeof UI.commentBlock.footer>) {
    if (!footer) return;
    const status = footer.status && footer.status.root;
    status?.closest('.prr-actions > *')?.classList.add('prr-lead');
  }
  // node id -> the annotations on a comment, yours or another's, kept so an open editor outlives a redraw
  const annotations = new Map<string, PrrAnnotateHandle>();
  const requested = (data: PrrBlockData, node: string) => (data.data[node] || {}).request || '';
  const annotated = (data: PrrBlockData, row: PrrBlockRow) => !!(row.pending && row.mine && UI.annotate.parse(requested(data, row.node_id)).list.length);
  function annotate(ctx: PrrPageCtx, data: PrrBlockData, p: PrrOnPage, row: PrrBlockRow) {
    const key = row.node_id;
    let made = annotations.get(key);
    if (!made) {
      const place = row.path ? row.path + ((row.line as number) > 0 ? ' line ' + row.line : '') : '';
      made = UI.annotate.build({ place, value: requested(data, key), save: async (text, was) => {
        const reply = await save(ctx, row, { request: text, request_was: was }) as PrrBlockReply & { conflict?: string };
        if (reply.conflict !== undefined) return { conflict: reply.conflict };
        if (reply.ok) B.redraw();
        return reply.ok;
      } });
      annotations.set(key, made);
    }
    made.update(requested(data, key));
    made.bind(p.bodyEl as HTMLElement | null);
  }
  const ADD = 'summary, [aria-haspopup="true"], [aria-haspopup="menu"], [aria-haspopup="dialog"], [aria-label="Add or remove reactions"]';
  // Pencil, copy and AI, together after GitHub's add-reaction button and ahead of the reactions, so that no number of them
  // wraps these away. With no reaction row, copy and AI lead our own buttons.
  function placeButtons(p: PrrOnPage, key: string | null, pops: HTMLElement | null | undefined, ours: ShadowRoot | null | undefined) {
    const made = key ? annotations.get(key) : undefined;
    const reactions = Array.from(p.container.querySelectorAll(REACTIONS)).find((n) => n.getClientRects().length);
    const row = reactions ? reactions.querySelector('.js-comment-reactions-options') || reactions : ours && ours.querySelector('.prr-actions');
    const add = reactions && row ? Array.from(row.children).find((n) => !n.matches('.prr-ann-pen, .prr-pops') && (n.matches(ADD) || !!n.querySelector(ADD))) : null;
    // GitHub's emoji button is not one size on every page
    const emoji = add && [add, ...add.querySelectorAll('button, summary')].find((n) => n.matches('button, summary') && n.getBoundingClientRect().height > 0);
    // Files changed fills this button differently from the Overview page, so it takes the Overview's look (overlay.css)
    emoji?.setAttribute('data-prr-react', '');
    let after = add || null;
    [made && made.pencil, pops].forEach((node) => {
      if (!node) return;
      if (emoji) node.style.setProperty('--prr-pen', emoji.getBoundingClientRect().height + 'px');
      // with no reaction row the pencil is in our block, under the convention
      if (!reactions && made && node === made.pencil) { if (node.parentNode !== made.root) made.root.append(node); return; }
      if (!row) return;
      // the pencil's own margin is the gap to the buttons after it
      if (node === pops) node.style.marginLeft = after && after === made?.pencil ? '0' : '';
      const next = after ? after.nextSibling : row.firstChild;
      if (next !== node) row.insertBefore(node, next);
      after = node;
    });
  }
  function forgetAnnotations(key: string) {
    const made = annotations.get(key);
    if (made) { made.detach(); made.pencil.remove(); annotations.delete(key); }
  }

  // The latest comment of the thread that is on the page: a reply GitHub has not drawn yet has not been seen
  function seenIn(thread: PrrBlockRow[]) {
    const shown = B.onPage().filter((p) => { const row = match(last.data!, p); return !!row && thread.some((r) => r.node_id === row.node_id); });
    return self.PRR_MARKS.latest(shown.map((p) => ({ id: p.id, pending: C.isPending(p.comment) }))) || self.PRR_MARKS.latest(thread);
  }
  // A pending comment's status is saved on it alone; a submitted thread's on its first submitted comment. The same kind of status
  // elsewhere in the thread is cleared, or it would show in its place.
  async function saveStatus(ctx: PrrPageCtx, row: PrrBlockRow, status: PrrStatusName | null) {
    const data = last.data!, thread = threadOf(data, row), on = row.pending ? row : thread.find((r) => !r.pending) || row;
    let reply = await save(ctx, on, status === 'addressed' || status === 'reply' ? { status, seen_id: seenIn(thread) } : { status });
    // a pending comment's status is its own
    for (const other of row.pending ? [] : thread) {
      if (!reply.ok) break;
      const kept = (data.data[other.node_id] || {}).status;
      if (reply.ok && other.node_id !== on.node_id && (kept === 'addressed' || kept === 'reply')) reply = await save(ctx, other, { status: null });
    }
    return reply;
  }

  // why a thread's status was not saved, kept so the message outlives a redraw, until the next try
  const unsaved = new Map<string, string>();
  function tellUnsaved(row: PrrBlockRow, said: HTMLElement) {
    const words = unsaved.get(row.thread || row.node_id);
    if (!words) return;
    const box = UI.notice.build({ tone: 'danger', text: words }).root;
    UI.errors.link(box, words);
    said.replaceChildren(box);
  }

  // another tab saved (content/seen.js hears it): the highlights follow it
  B.kept = function (comments: Record<string, { request?: string }>) {
    annotations.forEach((_, node) => {
      const value = (comments[node] || {}).request || '';
      [held.data, last.data, early.data].forEach((data) => { if (data && (data.data[node] || value)) (data.data[node] ||= {}).request = value || undefined; });
    });
    B.redraw();
  };
  function handlersFor(ctx: PrrPageCtx, row: PrrBlockRow, said: HTMLElement, rootOf: () => ShadowRoot | undefined) {
    return {
      draft: () => PRR.agent.start('draft', [row.node_id]),
      // your posted comment is checked against the newer commits; someone else's is a job like Explain
      check: () => { if (PRR.reply.footer(row).check) PRR.reply.check(row.node_id); else PRR.agent.start('check', [row.node_id]); },
      explain: () => PRR.agent.explain(row.node_id),
      address: () => PRR.agent.address([row.node_id]),
      showCheck: () => PRR.reply.reopenCheck(row.node_id),
      improve: () => PRR.ai.rewrite(row.node_id),
      setup: () => self.PRR_SWITCH.send({ v: PRR.contract.version, type: PRR.contract.message.OPEN_OPTIONS, section: 'h-ai' }),
      copy: (k: PrrCopyKind) => B.copy(ctx, k as PrrPromptKind, (fresh) => fresh.comments.filter((r) => r.node_id === row.node_id)),
      set: async (status: PrrStatusName | null) => {
        const reply = await saveStatus(ctx, row, status), key = row.thread || row.node_id;
        if (!reply.ok) { unsaved.set(key, reply.state === 'host-error' ? 'Status not saved. Reload the page and try again.' : 'Status not saved. ' + UI.errors.words(reply)); tellUnsaved(row, said); return; }
        if (unsaved.delete(key)) said.replaceChildren();
        B.redraw();
        const root = rootOf();
        const button = root && root.querySelector<HTMLElement>('[data-act="status"]');
        if (button) button.focus();
      }
    };
  }

  // In a thread the buttons are in the thread's own row, so the comment's block holds everything else
  function build(ctx: PrrPageCtx, data: PrrBlockData, p: PrrOnPage, row: PrrBlockRow, kind: PrrKind, threaded: boolean) {
    const view = Object.assign(viewOf(data, row, kind), { link: B.linkTo(ctx, row) });
    const said = el('div', {});
    const handlers = handlersFor(ctx, row, said, () => (drawn.get(row.node_id) || {}).root);
    const footer = threaded ? null : UI.commentBlock.footer(view, handlers);
    const buttons = footer && footer.root, convention = UI.commentBlock.convention(view);
    const reply = PRR.reply && PRR.reply.box(row.node_id);
    oneRow(footer);
    // one order everywhere: what is said, then any reply and AI's suggestion, and the buttons are last
    const notes = annotations.get(row.node_id);
    const parts: (HTMLElement | null | undefined)[] = [convention, notes && notes.root, said, reply, buttons];
    if (!threaded) tellUnsaved(row, said);
    const { host: node, root: shadow } = UI.shadow('div', 'prr-block', ...parts);
    if (p.container.closest('[data-testid="review-thread"]')) node.classList.add('prr-in-thread');
    if (p.issue) node.classList.add('prr-in-comment');
    node.dataset.prrBlock = String(row.node_id);
    // what the agent says goes below the comment's own buttons, so in a box of its own
    const box = PRR.agent && PRR.agent.box(row.node_id);
    const result: HTMLElement | null = box ? UI.shadow('div', 'prr-block', box).host : null;
    if (result) { result.classList.add('prr-result-host'); result.dataset.prrBlock = String(row.node_id); if (node.classList.contains('prr-in-thread')) result.classList.add('prr-in-thread'); if (p.issue) result.classList.add('prr-in-comment'); }
    return { node, root: shadow, result, empty: !box && !parts.some((part) => part && (part !== said || said.firstChild)), label: UI.commentBlock.label(view), said, pops: footer && footer.pops };
  }

  // the agent button is redrawn with its block or bar: the focus goes to the new one
  function refocus(pops: HTMLElement | null | undefined, had: Element) {
    const button = pops?.shadowRoot?.querySelector<HTMLElement>('[data-acts]');
    if (!button) return;
    if (had.hasAttribute('data-prr-quiet')) UI.kit.returnFocus(button); else button.focus({ preventScroll: true });
  }

  // a control with no data-act is found again by its kind, class and link, and its place among those like it
  const like = (n: Element) => [n.localName, n.classList[0], n.getAttribute('href')].join(' ');
  const likeIt = (of: Element, block: ShadowRoot, result: HTMLElement | null | undefined) =>
    [block, result?.shadowRoot].flatMap((root) => Array.from(root?.querySelectorAll<HTMLElement>('a[href], button, summary') || [])).filter((n) => like(n) === like(of));

  // after GitHub's reaction row when that follows our block, else right after the block
  function placeResult(p: PrrOnPage, node: HTMLElement, result: HTMLElement | null | undefined) {
    if (!result || !node.isConnected) return;
    let after: Element | null = p.container.querySelector(REACTIONS);
    while (after && after.parentElement !== node.parentElement) after = after.parentElement;
    if (!after || after === node || !(node.compareDocumentPosition(after) & Node.DOCUMENT_POSITION_FOLLOWING)) after = node;
    if (after.nextElementSibling !== result) { const focus = result.shadowRoot!.activeElement as HTMLElement | null; after.after(result); focus?.focus({ preventScroll: true }); }
    result.style.marginLeft = node.style.marginLeft;
    result.style.marginRight = node.style.marginRight;
  }

  // GitHub indents a comment's text and reactions under the author's name. The block goes at the end of the last indented part, so
  // that its edges are the text's edges. A comment with no indent keeps it as its own last part.
  function lastPart(p: PrrOnPage) {
    const parts = (node: Element) => Array.from(node.children).filter((n) => !n.hasAttribute('data-prr-block'));
    const all = parts(p.container);
    const column = all.find((n) => n.contains(p.bodyEl));
    const indent = (n: Element) => getComputedStyle(n).marginLeft;
    if (!column || !parseFloat(indent(column))) return all.pop()!;
    const indented = all.filter((n) => indent(n) === indent(column)).pop();
    return parts(indented!).pop() || indented!;
  }

  // the block is always inside its own comment: its last part when the thread has a reply box, else after the text
  function spot(p: PrrOnPage): Element {
    // the block sits under a review comment's text, and GitHub's reaction buttons under the block. The React page draws
    // those late, so there the text itself is the anchor
    const html = p.issue ? null : p.bodyEl?.closest('[class*="BodyHTMLContainer__"]');
    const text = html && Array.from(html.children).find((n) => n.contains(p.bodyEl));
    for (let n = p.issue || text ? null : p.container.querySelector(REACTIONS); n && n !== p.container; n = n.parentElement) {
      let prev = n.previousElementSibling;
      while (prev && prev.matches('[data-prr-block], .prr-ann-host')) prev = prev.previousElementSibling;
      if (prev) return prev;
    }
    const card = p.issue ? null : p.container.closest('.js-resolvable-timeline-thread-container, .js-inline-comments-container, .js-line-comments');
    if (card && card.querySelector('.inline-comment-form-container')) {
      const last = lastPart(p);
      if (last) return last;
    }
    // a general comment's text is a table cell: the block goes after the table
    let ref: Element = p.issue ? (p.bodyEl!.tagName === 'TD' && p.bodyEl!.closest('table')) || p.bodyEl! : text || C.after(p.comment)!;
    while (ref.nextElementSibling && ref.nextElementSibling.hasAttribute('data-prr-points')) ref = ref.nextElementSibling;
    return ref;
  }
  const inPlace = (at: Element, node: Element) => node.previousElementSibling === at;
  // Where a comment's block goes, and the space at each side: where GitHub pads the text's own box, and not a box around it, the
  // block takes the same. This reads the layout, so many are read before any block is put in the page.
  function spotOf(p: PrrOnPage): PrrBlockSpot {
    const style = p.comment.flavour === 'classic' && !p.issue && p.bodyEl ? getComputedStyle(p.bodyEl) : null;
    const side = (padding: string) => (parseFloat(padding) ? padding : '');
    return { after: spot(p), left: style ? side(style.paddingLeft) : null, right: style ? side(style.paddingRight) : null };
  }
  // Puts the block in the page and gives back its fit, for together() to run.
  function place(p: PrrOnPage, node: HTMLElement, root: ShadowRoot, at = spotOf(p)): PrrFit {
    at.after.after(node);
    if (at.left !== null) node.style.marginLeft = at.left;
    if (at.right !== null) node.style.marginRight = at.right;
    watcher.observe(document.documentElement, { subtree: true, attributeFilter: ['aria-hidden'] });
    watcher.observe(root, { subtree: true, childList: true });
    follow(node, root);
    release(node);
    const footer = root.querySelector('.prr-footer');
    fitting.set(node, { comment: p.container, text: p.bodyEl, footer, row: null });
    sizes.observe(p.container);
    if (footer) sizes.observe(footer);
    return fit(node, root);
  }

  // Our buttons share the line of GitHub's reaction buttons when there is room. Nothing of GitHub's is touched and the block stays
  // where it is in the page: it is pulled up by the measured distance, and the footer starts after the last reaction. With no
  // reaction row, something between it and the block, or too little room, the block keeps its own line.
  // the React page's label goes on: "Reactions for sam's comment, ..."
  const REACTIONS = '[role="toolbar"][aria-label^="Reactions"], .comment-reactions';
  const fitting = new WeakMap<Element, { comment: Element | null; text?: Element | null; footer: Element | null; row: Element | null }>();   // block -> its comment, and what is watched for it
  // Only what changed size is fitted again: what is near the screen a frame later (a fit inside the observer's own call is reported
  // as a ResizeObserver loop), and the rest once the sizes have settled, so a window being dragged stays smooth.
  const SETTLE_MS = 150;
  let resized = 0, settling: ReturnType<typeof setTimeout> | undefined;
  const changedSize = new Set<Element>(), unfitted = new Set<PrrDrawn | PrrBar>();
  const sizes = new ResizeObserver((entries) => {
    entries.forEach((entry) => changedSize.add(entry.target));
    if (!resized) resized = requestAnimationFrame(() => { resized = 0; refit(true); });
    clearTimeout(settling);
    settling = setTimeout(() => refit(false), SETTLE_MS);
  });
  function release(node: Element) {
    const had = fitting.get(node);
    if (had) [had.comment, had.footer, had.row].forEach((n) => { if (n) sizes.unobserve(n); });
  }
  function refit(nearOnly: boolean) {
    const changed = (had: PrrDrawn | PrrBar) => { const of = fitting.get(had.node); return !!of && [of.comment, of.footer, of.row].some((n) => n && changedSize.has(n)); };
    drawn.forEach((had) => { if (changed(had)) unfitted.add(had); });
    bars.forEach((bar) => { if (changedSize.has(bar.card) || changed(bar)) unfitted.add(bar); });
    changedSize.clear();
    const near = (node: Element) => { const box = node.getBoundingClientRect(); return box.bottom > -innerHeight && box.top < 2 * innerHeight; };
    const due = new Set([...unfitted].filter((had) => had.node.isConnected && (!nearOnly || near(had.node))));
    unfitted.forEach((had) => { if (due.has(had) || !had.node.isConnected) unfitted.delete(had); });
    together([...drawn.values()].filter((had) => due.has(had)).map((had) => fit(had.node, had.root)));
    together([...bars.values()].filter((bar) => due.has(bar)).map(function* (bar): PrrFit {
      const at = barSpot(bar.card, bar.p!);
      // a reply form that opened or closed changes the row ours belongs in: the next pass moves it
      if (!atSpot(bar.node, at)) { PRR.loop.schedule(); return; }
      yield* settleBar(bar, at);
    }));
  }
  // A fit reads the layout and writes styles, with a yield between the two. Run side by side, every read there is comes before any
  // write, however many steps each fit takes, so the page is laid out once a round and not once a block.
  function together(fits: PrrFit[]) {
    const due = { read: fits, write: [] as PrrFit[] };
    const run = (kind: 'read' | 'write') => { const all = due[kind]; due[kind] = []; all.forEach((one) => { const step = one.next(); if (!step.done) due[step.value].push(one); }); };
    while (due.read.length || due.write.length) {
      while (due.read.length) run('read');
      run('write');
    }
  }
  function lastLine(comment: Element) {
    const row = Array.from(comment.querySelectorAll(REACTIONS)).find((n) => n.getClientRects().length);
    if (!row) return null;
    const all = Array.from(row.querySelectorAll('button, summary, .prr-ann-pen, .prr-pops')).filter((n) => !n.closest('[popover], details-menu'))
      .map((n) => Object.assign(n.getBoundingClientRect(), { from: n })).filter((r) => r.width && r.height);
    if (!all.length) return null;
    const top = Math.max(...all.map((r) => r.top));
    const line = all.filter((r) => r.top > top - r.height / 2);
    return { row, top, at: line.find((r) => r.top === top)!.from, above: all.filter((r) => !line.includes(r)), bottom: Math.max(...line.map((r) => r.bottom)), right: Math.max(...line.map((r) => r.right)) };
  }
  // A convention's box has the edges of the comment's text, on every page. Where the block is wider than the text, as on
  // Overview, the box is inset by the difference, and never touches the card.
  function* inset(node: HTMLElement, root: ShadowRoot): PrrFit {
    const held = fitting.get(node), box = root.querySelector<HTMLElement>('.prr-convention');
    if (!box || !held?.text?.getClientRects().length || !node.offsetWidth) return;
    const style = getComputedStyle(held.text), text = held.text.getBoundingClientRect(), own = node.getBoundingClientRect();
    const start = text.left + parseFloat(style.paddingLeft), card = held.comment!.getBoundingClientRect().right;
    let end = text.right - parseFloat(style.paddingRight);
    if (card - end < 4) end = card - 16;
    yield 'write';
    box.style.marginLeft = Math.max(0, start - own.left) + 'px';
    box.style.marginRight = Math.max(0, own.right - end) + 'px';
    yield 'read';
  }
  function* fit(node: HTMLElement, root: ShadowRoot): PrrFit {
    yield* inset(node, root);
    const held = fitting.get(node), footer = root.querySelector<HTMLElement>('.prr-footer');
    if (!held || !footer) return;
    const actions = footer.querySelector(':scope > .prr-actions');
    const line = lastLine(held.comment!);
    const buttons = actions ? (Array.from(actions.children) as HTMLElement[]).filter((n) => n.offsetWidth) : [];
    let room = false, box: DOMRect | null = null;
    if (line && buttons.length && node.previousElementSibling) {
      if (held.row !== line.row) {
        if (held.row) sizes.unobserve(held.row);
        sizes.observe(held.row = line.row);
      }
      box = node.getBoundingClientRect();
      const need = buttons.reduce((sum, n) => sum + Math.ceil(n.getBoundingClientRect().width), 8 * (buttons.length - 1));
      const under = node.previousElementSibling.getBoundingClientRect().bottom - line.bottom;
      // only the padding under the reactions may lie between them and the block, and the actions must be the footer's top
      const all = Array.from(root.children) as HTMLElement[];
      room = !all.slice(0, all.indexOf(footer)).some((n) => n.offsetHeight) && under >= 0 && under <= 16 && box.right - line.right - 8 >= need &&
        // an earlier line of wrapped reactions must not end up right over the buttons
        line.above.every((r) => line.top - r.bottom >= 8 || box!.right - need - r.right >= 8) && !(Array.from(footer.children) as HTMLElement[]).some((n) => n !== actions && n.offsetHeight);
    }
    yield 'write';
    if (!room) {
      if (!node.classList.contains('prr-beside')) return;
      node.classList.remove('prr-beside');
      node.style.marginTop = '';
      footer.style.marginLeft = '';
      return;
    }
    if (!node.classList.contains('prr-beside')) {
      node.classList.add('prr-beside');
    }
    const left = Math.max(0, line!.right + 8 - box!.left) + 'px';
    if (footer.style.marginLeft !== left) footer.style.marginLeft = left;
    yield 'read';
    // the reactions are measured again: blocks above may have moved them since the first read
    const off = line!.at.getBoundingClientRect().top - actions!.getBoundingClientRect().top;
    if (Math.abs(off) <= 0.5) return;
    const margin = (parseFloat(getComputedStyle(node).marginTop) + off) + 'px';
    yield 'write';
    node.style.marginTop = margin;
  }

  // GitHub marks a thread aria-hidden until it is entered, and its own buttons are no Tab stop until then. Ours do the same.
  const stops = new WeakMap<Element, string | null>();
  function follow(node: Element, root: ShadowRoot) {
    node.removeAttribute('aria-hidden');
    const hidden = !!(node.parentElement && node.parentElement.closest('[aria-hidden="true"]'));
    root.querySelectorAll('a[href], button, input, textarea, select, summary, [tabindex]').forEach((n) => {
      if (hidden) {
        if (!stops.has(n)) stops.set(n, n.getAttribute('tabindex'));
        n.setAttribute('tabindex', '-1');
      } else if (stops.has(n)) {
        const was = stops.get(n);
        if (was === null) n.removeAttribute('tabindex'); else n.setAttribute('tabindex', was!);
        stops.delete(n);
      }
    });
  }
  // only the blocks a change reaches: one hidden inside what changed, or one whose own content changed
  const moved = new Set<Node>();
  const watcher = new MutationObserver((changes) => {
    const due = moved.size > 0;
    changes.forEach((change) => moved.add(change.target));
    if (due) return;
    requestAnimationFrame(() => {
      const targets = [...moved];
      moved.clear();
      [...drawn.values(), ...bars.values()].forEach((had) => {
        if (targets.some((t) => t.contains(had.node) || had.root === t || had.root.contains(t))) follow(had.node, had.root);
      });
    });
  });

  // ---- one row of buttons a thread ----------------------------------------------------------------------------------------------
  const LINES = '.js-inline-comments-container, .js-line-comments';
  // the whole card where there is one, so its Resolve conversation row is inside; else the comments on one line
  const cardOf = (p: PrrOnPage) => (p.issue ? null : withComposer(p.container.closest(CARD)) || p.container.closest(LINES) || p.container.closest('[class*="ReviewThreadContainer__"]'));
  // GitHub's React reply box with its Resolve button
  const COMPOSER = '[class*="composer__"], #react-issue-comment-composer';
  const THREAD = '[data-testid="review-thread"]';
  const threadCards = A.kept(() => Array.from(document.querySelectorAll(THREAD))), composers = A.kept(() => document.querySelectorAll(COMPOSER).length);
  // On the Overview page that box is beside the thread, not in it: the card is then what holds both, and only this thread.
  function withComposer(card: Element | null) {
    if (!card || !card.matches(THREAD) || !composers() || card.querySelector(COMPOSER)) return card;
    // in page order, so what holds another thread holds the one before or after
    const all = threadCards(), at = all.indexOf(card), beside = [all[at - 1], all[at + 1]];
    for (let n = card.parentElement; n && !beside.some((other) => other && n!.contains(other)); n = n.parentElement) if (n.querySelector(COMPOSER)) return n;
    return card;
  }
  // Where ours goes inside GitHub's reply box: the line holding Resolve, ahead of its first button. The reply input is a button
  // too, and ours comes after it. Nothing of GitHub's moves in the page.
  function inComposer(resolve: Element): PrrBarSpot | null {
    const composer = resolve.closest(COMPOSER);
    return composer && inRow(composer, resolve, resolve);
  }
  const INPUT = '[class*="CompactCommentInputContainer__"]';
  function inRow(composer: Element, button: Element, resolve?: Element): PrrBarSpot | null {
    const theirs = (n: Element) => Array.from(n.querySelectorAll('button, textarea')).filter((c) => !c.closest('[data-prr-block]'));
    let row = button.parentElement!;
    while (row !== composer && theirs(row).length < 2) row = row.parentElement!;
    // the classic reply form wraps its two buttons in a floated box: the row is the form's actions
    const actions = row.closest('.form-actions');
    if (actions && composer.contains(actions)) row = actions as HTMLElement;
    const before = Array.from(row.children).find((n) => !n.matches('[data-prr-block], textarea, [class*="CompactCommentInputContainer__"]') && (n.matches('button') || n.querySelector('button')) && !n.querySelector('textarea'));
    if (!before) return null;
    const isCancel = (n: Element) => (n.textContent || '').trim() === 'Cancel';
    const others = Array.from(row.children).filter((n) => !n.matches('[data-prr-block]'));
    const follower = others[others.indexOf(before) + 1];
    const at = isCancel(before) ? follower || before : before;
    const prior = others[others.indexOf(at) - 1];
    const cancelled = prior ? isCancel(prior) : false;
    return { after: prior || row, before: at, row, resolve, cancelled };
  }

  // A reply box with no Resolve in it: below its input, or in the row of its Cancel and Add review comment once it is open. Only a
  // row GitHub lays out as a flex row can take ours without its own buttons moving.
  function inReply(card: Element, p: PrrOnPage): PrrBarSpot | null {
    // GitHub's classic form actions take ours whatever their layout: overlay.css makes them a flex row
    const flex = (n: Element) => n.matches('.form-actions') || getComputedStyle(n).display === 'flex';
    for (const box of Array.from(card.querySelectorAll(COMPOSER + ', .inline-comment-form-container.open'))) {
      if (p.container.contains(box) && p.container !== card) continue;
      const last = Array.from(box.querySelectorAll('button')).filter((b) => !b.closest('[data-prr-block], [popover]') && b.getClientRects().length).pop();
      if (!last) continue;
      if (!last.matches(INPUT)) {
        const spot = inRow(box, last);
        if (spot && spot.row !== box && flex(spot.row!)) return spot;
      } else if (!flex(last.parentElement!)) return { after: last, under: true };
    }
    return null;
  }

  // GitHub's row with Resolve conversation, when this thread shows one; else the place a row of ours goes
  function barSpot(card: Element, p: PrrOnPage): PrrBarSpot {
    const resolves = Array.from(card.querySelectorAll('button')).filter((b) => PRR.anchors.header.resolveButton(b) === b && A.resolve.there(b));
    // the reply box's own Resolve comes before an icon button in the card's heading
    const resolve = resolves.find((b) => b.closest(COMPOSER)) || resolves[0];
    const inside = resolve && inComposer(resolve);
    if (inside) return inside;
    // a Resolve row still shown is the bottom row, below the reply form
    const replying = !resolve || A.resolve.covered(resolve) || card.querySelector(COMPOSER) ? inReply(card, p) : null;
    if (replying) return replying;
    if (resolve) {
      let row: Element = resolve;
      while (row.parentElement !== card && row.getBoundingClientRect().width < card.clientWidth - 40) row = row.parentElement!;
      // with GitHub's button covered and nothing else in its row, ours is a row of its own
      if (A.resolve.covered(resolve) && !Array.from(row.querySelectorAll('button, input, textarea, select, summary, a[href]')).some((n) => n.getClientRects().length)) return { after: row };
      return { after: row, row, resolve };
    }
    const reply = card.querySelector('.inline-comment-form-container');
    // after the whole reply row, never beside the avatar inside it
    if (reply) return { after: reply.closest('.review-thread-reply') || reply };
    // a card that is the comment itself takes the row inside it
    let after = card === p.container ? Array.from(card.children).filter((n) => !n.matches('.prr-thread')).pop()! : p.container;
    while (after.nextElementSibling && after.nextElementSibling.matches('[data-prr-block]:not(.prr-thread), [data-prr-points]')) after = after.nextElementSibling;
    return { after };
  }

  // Where GitHub's reply row beside ours is painted another colour than what is behind ours (the Overview layout), ours takes
  // that colour and covers the line between them. The colour is read from GitHub's row, so it follows the theme.
  const opaque = (n: Element) => { const c = getComputedStyle(n).backgroundColor; return c === 'transparent' || /[,/] *0\)$/.test(c) ? '' : c; };
  function behind(from: Element | null) {
    for (let n = from; n; n = n.parentElement) if (opaque(n)) return opaque(n);
    return '';
  }
  // the element that paints a row: the row, the only child filling it, or a wrapper round it that ours is not in
  function painter(row: Element, ours: Element) {
    // a control's own background is not the row's
    for (let n: Element | null = row; n && !n.matches('button, input, textarea, select, summary, a'); n = n.children.length === 1 ? n.children[0]! : null) if (opaque(n)) return n;
    for (let n = row.parentElement; n && !n.contains(ours); n = n.parentElement) if (opaque(n)) return n;
    return null;
  }
  function beneath(node: HTMLElement, card: Element, row?: Element) {
    let below: Element | null = null;
    for (let n: Element | null = node; n && n !== card && !below; n = n.parentElement) {
      below = n.nextElementSibling;
      while (below && !below.getBoundingClientRect().height) below = below.nextElementSibling;
    }
    // only a row of controls: GitHub's reply box and Resolve, never the next thing in the page
    const beside = below && (below.matches('button, textarea, input') || below.querySelector('button, textarea, input')) ? below : row;
    const theirs = beside ? painter(beside, node) : null;
    if (!theirs || opaque(theirs) === behind(node.parentElement)) return null;
    // a thick border is the room for our Reply band (overlay.css), not a line
    const line = beside === below ? parseFloat(getComputedStyle(theirs).borderTopWidth) || 0 : 0;
    return { colour: opaque(theirs), line: line > 4 ? 0 : line };
  }
  function* surface(node: HTMLElement, card: Element, row?: Element): PrrFit {
    const found = beneath(node, card, row);
    if (!found) return;
    const { colour, line } = found;
    yield 'write';
    node.style.background = colour;
    if (!line) return;
    node.style.position = 'relative';
    node.style.zIndex = '1';
    node.style.marginBottom = -line + 'px';
  }
  new MutationObserver(() => PRR.loop.schedule()).observe(document.documentElement, { attributeFilter: ['data-color-mode', 'data-light-theme', 'data-dark-theme'] });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => PRR.loop.schedule());

  // the block holds more than its buttons
  const said = (root: ShadowRoot, actions: Element | null) => (Array.from(root.querySelector('.prr-footer')?.children || []) as HTMLElement[]).some((n) => n !== actions && n.offsetHeight) ||
    (Array.from(root.children) as HTMLElement[]).some((n) => n.matches('div:not(.prr-footer), section') && n.offsetHeight);

  // the row drawn right above ours in the card. One left empty by covering GitHub's Resolve has no height, and ours may be in its wrapper
  function rowAbove(node: Element, card: Element) {
    for (let n: Element | null = node; n && n !== card; n = n.parentElement) {
      for (let above = n.previousElementSibling; above; above = above.previousElementSibling) if (above.getBoundingClientRect().height) return above;
    }
    return null;
  }
  // Everything fitBar() reads, as it lies now. While it is as the last fit left it, there is nothing to fit: GitHub changes the page
  // all the time, and a fit clears and writes the styles of every thread's row and has the page laid out six times over.
  function laidOut(bar: PrrBar, at: PrrBarSpot) {
    const { node, root, card } = bar, from = card.getBoundingClientRect(), above = rowAbove(node, card), actions = root.querySelector('.prr-actions');
    // a control that is not drawn (GitHub's covered Resolve) has no place: measured from the card, its 0 would change with every scroll
    const where = (n: Element) => { const r = n.getBoundingClientRect(); return !r.width && !r.height ? 0 : [r.left - from.left, r.top - from.top, r.width, r.height].map((v) => Math.round(v * 10) / 10); };
    const row = at.row ? [at.row, ...at.row.querySelectorAll('button, input, textarea, select, summary, a[href]')].map(where) : null;
    return JSON.stringify([from.width, where(node), actions && [actions, ...actions.children].map(where), row, !!at.before, !!at.under, !!at.row && at.row.hasAttribute('data-prr-foot'), said(root, actions),
      !!at.resolve && A.resolve.covered(at.resolve), above && getComputedStyle(above).borderBottomWidth, at.before || at.under ? null : beneath(node, card, at.row)]);
  }
  function* settleBar(bar: PrrBar, at: PrrBarSpot): PrrFit {
    if (bar.fitted && bar.fitted === laidOut(bar, at)) return;
    yield 'write';
    yield* fitBar(bar.node, bar.root, at, bar.card);
    yield 'read';
    bar.fitted = laidOut(bar, at);
  }

  // the padding ours needs inside a box of GitHub's, less what the box has: top, right, bottom, left
  function missing(box: Element, ...want: number[]) {
    const has = getComputedStyle(box);
    return [has.paddingTop, has.paddingRight, has.paddingBottom, has.paddingLeft].map((v, i) => Math.max(0, want[i]! - (parseFloat(v) || 0)) + 'px').join(' ');
  }

  // Our buttons end where the row's own content ends, on the line of GitHub's buttons when there is room for them
  function* fitBar(node: HTMLElement, root: ShadowRoot, at: PrrBarSpot, card: Element): PrrFit {
    const actions = root.querySelector<HTMLElement>('.prr-actions');
    node.classList.remove('prr-joined', 'prr-after-cancel', 'prr-inrow', 'prr-wide', 'prr-split', 'prr-ruled', 'prr-under-input');
    node.style.borderTop = node.style.marginTop = node.style.marginBottom = node.style.padding = node.style.background = node.style.position = node.style.zIndex = '';
    node.classList.toggle('prr-own', !at.row && !at.under);
    card.querySelectorAll('[data-prr-foot]').forEach((n) => { if (n !== at.row || !at.before) n.removeAttribute('data-prr-foot'); });
    card.querySelectorAll('[data-prr-emptied]').forEach((n) => { if (n !== at.after) n.removeAttribute('data-prr-emptied'); });
    if (at.under) {
      yield 'read';
      const pad = missing(node.parentElement!, 0, 8, 8, 8);
      yield 'write';
      node.classList.add('prr-inrow', 'prr-under-input');
      node.style.padding = pad;
      return;
    }
    if (at.before) {
      // one row at the foot of GitHub's reply box (overlay.css); anything we have to say takes a line of its own
      at.row!.setAttribute('data-prr-foot', '');
      node.classList.add('prr-inrow');
      node.classList.toggle('prr-after-cancel', !!at.cancelled);
      yield 'read';
      // GitHub's buttons stay together: with no room for all of them on one line, ours take the line above
      const across = getComputedStyle(at.row!), widths = Array.from(at.row!.children).filter((n) => n !== node && !n.matches(INPUT + ', textarea')).map((n) => n.getBoundingClientRect().width).filter(Boolean);
      const mine = actions ? (Array.from(actions.children) as HTMLElement[]).filter((n) => n.offsetWidth).map((n) => n.getBoundingClientRect().width) : [];
      const room = at.row!.clientWidth - parseFloat(across.paddingLeft) - parseFloat(across.paddingRight);
      // with more to say than buttons, the host gives up its box: the rest takes full lines and our buttons stay on GitHub's line
      const split = said(root, actions);
      const wide = !split && widths.concat(mine).reduce((sum, w) => sum + w + 8, -8) > room + 0.5;
      yield 'write';
      node.classList.toggle('prr-wide', wide);
      node.classList.toggle('prr-split', split);
      return;
    }
    yield 'read';
    // no second line under one of GitHub's
    const above = rowAbove(node, card);
    const ruled = !at.row && above && parseFloat(getComputedStyle(above).borderBottomWidth);
    // inside what is left of the row of a covered Resolve, GitHub's own padding and line already set ours apart
    const hides = !at.row && !!at.after.querySelector('[data-prr-covered]');
    const wrap = hides && node.parentElement !== card && node.parentElement!.contains(at.after) ? node.parentElement : null;
    const box = getComputedStyle(at.after), emptied = hides && at.after.clientHeight <= parseFloat(box.paddingTop) + parseFloat(box.paddingBottom);
    const inset = wrap && missing(wrap, 8, 12, 8, 12), lined = wrap && parseFloat(getComputedStyle(wrap).borderTopWidth);
    yield 'write';
    at.after.toggleAttribute('data-prr-emptied', emptied);
    if (ruled || lined) node.style.borderTop = '0';
    node.classList.toggle('prr-ruled', !!(ruled || lined));
    if (inset) node.style.padding = inset;
    yield 'read';
    if (!at.row || !actions) return yield* surface(node, card, at.row);
    const row = at.row.getBoundingClientRect();
    const theirs = Array.from(at.row.querySelectorAll('button, input, textarea, select, summary, a[href]')).map((n) => n.getBoundingClientRect()).filter((r) => r.width && r.height);
    if (!theirs.length) return yield* surface(node, card, at.row);
    // the row is padded the same at both sides, or has a control that ends at its right edge
    const edge = Math.max(row.right - (Math.min(...theirs.map((r) => r.left)) - row.left), ...theirs.map((r) => r.right));
    const padding = Math.max(0, node.getBoundingClientRect().right - edge) + 'px';
    yield 'write';
    node.style.paddingRight = padding;
    yield 'read';
    const buttons = (Array.from(actions.children) as HTMLElement[]).filter((n) => n.offsetWidth);
    const need = buttons.reduce((sum, n) => sum + Math.ceil(n.getBoundingClientRect().width), 8 * (buttons.length - 1));
    // GitHub's Resolve may be covered by ours: the row's line is then that of its last control
    const level = A.resolve.covered(at.resolve!) ? Array.from(at.row.querySelectorAll('button, input, textarea, select, summary, a[href]')).filter((n) => n.getClientRects().length).pop()! : at.resolve!;
    const button = level.getBoundingClientRect();
    const used = Math.max(...theirs.filter((r) => r.top < button.bottom && r.bottom > button.top).map((r) => r.right));
    const telling = said(root, actions);
    if (telling || edge - used - 8 < need) return yield* surface(node, card, at.row);
    yield 'write';
    node.classList.add('prr-joined');
    yield 'read';
    const mine = actions.getBoundingClientRect();
    // GitHub's button is measured again, for the same reason as the reactions in fit()
    const moved = level.getBoundingClientRect();
    const up = (moved.top + moved.height / 2 - (mine.top + mine.height / 2)) + 'px';
    yield 'write';
    node.style.marginTop = up;
    yield 'read';
    // pulled up, ours must still not end the card above the foot of GitHub's row, nor on the edge of GitHub's button
    const theirRow = at.row.getBoundingClientRect(), theirButton = level.getBoundingClientRect();
    const gap = Math.max(8, Math.min(16, theirButton.top - theirRow.top));
    const foot = Math.max(0, Math.max(theirRow.bottom, theirButton.bottom + gap) - node.getBoundingClientRect().bottom) + 'px';
    yield 'write';
    node.style.marginBottom = foot;
  }

  const atSpot = (node: Element, at: PrrBarSpot) => (at.before ? node.nextElementSibling === at.before : node.previousElementSibling === at.after);
  function* placeBar(bar: PrrBar, p: PrrOnPage, placed?: () => void): PrrFit {
    const at = barSpot(bar.card, p);
    yield 'write';
    if (!atSpot(bar.node, at)) {
      const active = bar.root.activeElement as HTMLElement | null;
      if (at.before) at.before.before(bar.node); else at.after.after(bar.node);
      bar.fitted = '';
      if (active) active.focus({ preventScroll: true });
    }
    bar.p = p;
    watcher.observe(document.documentElement, { subtree: true, attributeFilter: ['aria-hidden'] });
    watcher.observe(bar.root, { subtree: true, childList: true });
    sizes.observe(bar.card);
    replies.observe(bar.card, { subtree: true, childList: true, attributeFilter: ['class'] });
    follow(bar.node, bar.root);
    if (placed) placed();
    yield 'read';
    yield* settleBar(bar, at);
  }

  // Opening or cancelling GitHub's reply box changes the row ours belongs in, and may hide ours or take it away with the box. An
  // observer is called before the browser paints, so ours is moved here, at once: the next pass would show the wrong place first.
  // Nothing here may wait.
  const BOX = '.inline-comment-form-container', CONTROLS = 'button, textarea';
  const replies = new MutationObserver((changes) => {
    if (away || PRR.isOff() || self.PRR_SWITCH?.gone()) return;
    const touched = changes.filter((m) => (m.type === 'attributes' ? (m.target as Element).matches(BOX) :
      !PRR.loop.own(m) && [...m.addedNodes, ...m.removedNodes].some((n) => n.nodeType === 1 && ((n as Element).matches(CONTROLS) || !!(n as Element).querySelector(CONTROLS)))));
    if (!touched.length) return;
    // a thread GitHub drew again as a whole is left to the next pass
    const due = [...bars.values()].filter((bar) => bar.card.isConnected && bar.p && bar.p.container.isConnected && touched.some((m) => bar.card.contains(m.target)));
    together(due.map((bar) => placeBar(bar, bar.p!)));
  });

  function dropBar(card: Element) {
    const bar = bars.get(card);
    if (!bar) return;
    release(bar.node);
    sizes.unobserve(card);
    A.resolve.cover(card, false);
    card.querySelectorAll('[data-prr-foot], [data-prr-emptied]').forEach((n) => { n.removeAttribute('data-prr-foot'); n.removeAttribute('data-prr-emptied'); });
    bar.node.remove();
    bar.pops?.remove();
    bars.delete(card);
  }

  const resolving = new Set<string>(), refused = new Map<string, boolean>();     // threads GitHub is being asked about, and those it did not change, as they were
  // The buttons are the last comment's, the status is the thread's. A posted comment of yours anywhere in the thread gives it
  // Set status, and Check with AI checks that comment
  function paintBar(ctx: PrrPageCtx, data: PrrBlockData, card: Element, p: PrrOnPage, last_: PrrBlockRow, lastKind: PrrKind, theirs: ReturnType<typeof A.resolve.state>, onPage: Map<string, PrrOnPage>): PrrFit | null {
    const rows = threadOf(data, last_);
    // in a submitted conversation your pending reply keeps its own buttons, and the thread's row is the conversation's.
    // A new thread's row is its last comment's
    const own_ = !!(last_.pending && last_.mine && !rows[0]!.pending);
    const row = own_ ? rows[0]! : last_, kind = own_ ? B.kinds(data).get(row.node_id)! : lastKind;
    const view = viewOf(data, row, kind);
    const footers = PRR.reply ? rows.map((r) => [r, PRR.reply.footer(r)] as const) : [];
    const checked = (footers.find(([, f]) => f.check) || [])[0];
    view.posted = footers.some(([, f]) => f.posted);
    view.check = !!checked || !!view.canAgent;
    const shut = (footers.find(([, f]) => f.shut) || [])[0];
    view.shut = !!shut;
    // Improve with AI is for the last comment of yours here that has annotations
    const noted = rows.filter((r) => annotated(data, r)).pop();
    if (noted) offerImprove(view, data, noted);
    // GitHub's button says whether the thread is resolved; without one, the helper or the page's own mark does
    const thread = rows[0]!.thread;
    view.submitted = !!thread && !rows[0]!.pending;
    const mark = '[data-resolved="true"]';
    const marked = !!card.closest(mark) || !!card.querySelector(mark);
    const known = row.resolved ? true : marked;
    view.resolved = theirs ? theirs.resolved : known;
    if (theirs && refused.get(thread) !== theirs.resolved) refused.delete(thread);
    if (!view.submitted) view.posted = false;
    view.newReply = !row.pending && self.PRR_TRACKING.stateOf(data, row).newReply;
    view.canResolve = !!theirs;
    view.failed = refused.has(thread);
    view.busy = resolving.has(thread);
    const target = noted || row;
    const signature = JSON.stringify([target.node_id, view.newReply, view.submitted, view.resolved, view.canResolve, view.failed, view.busy, thread, row.node_id, kind, row.ai, view.place, view.agent, view.improve, view.canAgent, view.addressing, view.agentBusy, PRR.agent && PRR.agent.sig(row.node_id), view.status, view.posted, checked && checked.node_id, shut && shut.node_id, own(data), editor, PRR.reply && PRR.reply.sig(row)]);
    let bar = bars.get(card);
    if (!bar || !bar.node.isConnected || bar.signature !== signature) {
      // by its action first: the words of the status button change with the status
      const had = bar && bar.root.activeElement, act = had && had.getAttribute('data-act'), active = had && had.textContent;
      const inPops = bar?.pops?.shadowRoot?.activeElement;
      dropBar(card);
      card.querySelectorAll('.prr-thread').forEach((n) => n.remove());
      const said = el('div', {});
      tellUnsaved(row, said);
      const drawnRoot = () => (bars.get(card) || {}).root;
      const handlers = handlersFor(ctx, row, said, drawnRoot);
      const change = async (want: boolean, status: PrrStatusName | null) => {
        if (resolving.has(thread)) return;
        resolving.add(thread);
        const now = () => (card.isConnected ? card : cardOf(pageOf(row.node_id) || p));
        const button = () => (bars.get(now()!) || {} as Partial<PrrBar>).root?.querySelector<HTMLElement>('[data-act="status"]');
        const focus = () => { const b = button(); if (b) b.focus({ preventScroll: true }); return !!b && !!bars.get(now()!)?.root.activeElement; };
        const done = await A.resolve.change({ card: now, want, focus });
        const ours = !!bars.get(now()!)?.root.activeElement;
        resolving.delete(thread);
        if (!last.ctx || keyOf(last.ctx) !== keyOf(ctx)) return;
        if (done) last.data!.comments.forEach((r) => { if (r.thread === thread) r.resolved = want; });
        else refused.set(thread, !want);
        unsaved.delete(thread);
        if (done && !want) await handlers.set(status);
        B.redraw();
        if (ours) focus();
        await B.refresh();
      };
      Object.assign(handlers, { resolve: () => change(true, null), unresolve: (status: PrrStatusName | null) => change(false, status) });
      if (checked) handlers.check = handlersFor(ctx, checked, said, drawnRoot).check;
      if (shut) handlers.showCheck = handlersFor(ctx, shut, said, drawnRoot).showCheck;
      if (noted) handlers.improve = handlersFor(ctx, noted, said, drawnRoot).improve;
      const footer = UI.commentBlock.footer(view, handlers);
      if (!footer) return null;
      // AI's box stays under its comment and only its buttons come to this row
      oneRow(footer);
      const { host: node, root } = UI.shadow('div', 'prr-block', said, footer.root);
      node.classList.add('prr-thread');
      node.dataset.prrBlock = String(row.node_id);
      bar = { node, root, card, signature, pops: footer.pops, id: row.node_id, offers: rows.every((r) => r.pending) || (!!view.canResolve && (view.submitted || view.resolved) && !!root.querySelector('[data-act="status"]')) };
      // it may stand in GitHub's reply form, which saves on Cmd+Enter: what is typed in a box of ours is not for it
      ['keydown', 'keyup', 'keypress'].forEach((type) => node.addEventListener(type, (e) => { if ((e.composedPath()[0] as Element).matches('textarea, input')) e.stopPropagation(); }));
      bars.set(card, bar);
      // a late font or zoom widens the buttons with the card unchanged
      const drawnFooter = root.querySelector('.prr-footer');
      fitting.set(node, { comment: null, footer: drawnFooter, row: null });
      sizes.observe(drawnFooter!);
      placeButtons(onPage.get(row.node_id) || p, row.node_id, bar.pops, root);
      if (inPops) refocus(bar.pops, inPops);
      return placeBar(bar, p, () => {
        if (had && had.matches('textarea')) (had as HTMLElement).focus({ preventScroll: true });
        else if (had) { const again = Array.from(root.querySelectorAll('button')).find((b) => (act ? b.getAttribute('data-act') === act : b.textContent === active)); if (again) again.focus({ preventScroll: true }); }
      });
    }
    placeButtons(onPage.get(row.node_id) || p, row.node_id, bar.pops, bar.root);
    return placeBar(bar, p);
  }

  // Files changed gives GitHub's Pending pill only a title, so it gets the tooltip the Overview page shows
  function pendingTip(p: PrrOnPage) {
    const label = C.pendingLabel(p.comment);
    const titled = label && (label.matches('[title]') ? label : label.querySelector('[title]') || (label.parentElement!.matches('[title]') ? label.parentElement : null));
    if (!titled || !/pending/i.test(titled.getAttribute('title')!)) return;
    titled.setAttribute('data-prr-title', titled.getAttribute('title')!);
    titled.removeAttribute('title');
    UI.commentBlock.pillTip(titled, 'This review comment is pending');
  }

  // what GitHub drew again around an unchanged block: the label put back, the block moved back under its comment
  function tend(p: PrrOnPage, had: PrrDrawn, at: PrrBlockSpot): PrrFit | null {
    if (had.label && !had.label.isConnected) C.placeLabel(p.comment, had.label);
    if (had.empty) return null;
    placeResult(p, had.node, had.result);
    if (!inPlace(at.after, had.node)) {
      const active = had.root.activeElement as HTMLElement | null;
      const fitted = place(p, had.node, had.root, at);
      placeResult(p, had.node, had.result);
      if (active) active.focus({ preventScroll: true });
      return fitted;
    }
    follow(had.node, had.root);
    return fit(had.node, had.root);
  }

  let last: { ctx: PrrPageCtx | null; data: PrrBlockData | null } = { ctx: null, data: null }, away = false;     // away: the blocks are off the page until the next apply
  function paint() {
    const { ctx, data } = last;
    if (!ctx || away || PRR.isOff()) return { comments: 0, blocks: 0 };
    const kinds = B.kinds(data!);
    const pages = B.onPage();
    const seen = new Set<string>();
    const threads = new Map<Element, { p: PrrOnPage; row: PrrBlockRow; kind: PrrKind }>();     // card -> its last comment on the page
    const fits: PrrFit[] = [];
    // all found before anything is drawn: each look over the page holds until the page changes
    const cards = pages.map(cardOf), rows = pages.map((p) => match(data!, p)), spots = pages.map((p, at) => (rows[at] ? spotOf(p) : null));
    pages.forEach((p, at) => {
      const row = rows[at];
      if (!row) return;
      const key = row.node_id, kind = kinds.get(key)!;
      const card = cards[at];
      if (card) threads.set(card, { p, row, kind });
      annotate(ctx, data!, p, row);
      pendingTip(p);
      const signature = JSON.stringify([kind, row.ai, row.number, conventionOf(row), Object.assign({}, data!.data[key], { request: undefined }), !!card, own(data!), editor, PRR.agentName, PRR.reply && PRR.reply.sig(row), PRR.agent && PRR.agent.sig(key), !!(PRR.agent && PRR.agent.addressing()), !!(PRR.reply && PRR.reply.flags().check)]);
      const had = drawn.get(key);
      seen.add(key);
      if (had && (had.node.isConnected || had.empty) && had.signature === signature) { placeButtons(p, key, had.pops, had.root); const fitted = tend(p, had, spots[at]!); if (fitted) fits.push(fitted); return; }
      const active = had && (had.root.activeElement || had.result?.shadowRoot!.activeElement) as HTMLElement | null;     // an AI box moves into the new block and keeps the focus
      // the agent button stands apart, beside GitHub's reaction button
      const inPops = had?.pops?.shadowRoot?.activeElement as HTMLElement | null | undefined;
      const act = active && active.getAttribute('data-act');
      const shown = !!had && !!had.root.querySelector('.prr-more[aria-expanded="true"]');
      const opened = !!had && !!had.root.querySelector('.prr-convention-head[aria-expanded="true"]');
      const details = !!had?.result?.shadowRoot!.querySelector('details[open]');
      const place_ = had && active && !act ? likeIt(active, had.root, had.result).indexOf(active) : -1;
      if (had) { release(had.node); had.node.remove(); had.result?.remove(); had.pops?.remove(); if (had.label) had.label.remove(); }
      p.container.querySelectorAll('[data-prr-block]:not(.prr-thread), .prr-label').forEach((n) => n.remove());
      const made = build(ctx, data!, p, row, kind, !!card);
      // with no convention, footer or note there is nothing to put under the comment
      if (!made.empty) fits.push(place(p, made.node, made.root, spots[at]!));
      if (made.label) C.placeLabel(p.comment, made.label);
      if (opened) made.root.querySelector<HTMLElement>('button.prr-convention-head')?.click();
      if (details) made.result?.shadowRoot!.querySelector('details')?.setAttribute('open', '');
      if (shown) { const more = made.root.querySelector<HTMLElement>('.prr-more'); if (more) more.click(); }
      if (!made.empty) placeResult(p, made.node, made.result);
      drawn.set(key, { node: made.node, root: made.root, result: made.result, label: made.label, said: made.said, empty: made.empty, signature, pops: made.pops });
      placeButtons(p, key, made.pops, made.root);
      if (inPops) refocus(made.pops, inPops);
      else if (active && active.isConnected && made.node.isConnected && made.root.contains(active)) active.focus({ preventScroll: true });
      else if (place_ >= 0) likeIt(active!, made.root, made.result)[place_]?.focus({ preventScroll: true });
      else if (act) {
        // a result box's next state may not have the button that was focused (Stop): its first button, or else the comment's
        const inResult = !!had!.result && active!.getRootNode() === had!.result.shadowRoot;
        const again = made.root.querySelector<HTMLElement>('[data-act="' + act + '"]') || made.result?.shadowRoot!.querySelector<HTMLElement>('[data-act="' + act + '"]')
          || (inResult ? made.result?.shadowRoot!.querySelector<HTMLElement>('button') : null);
        if (again) { if (active!.hasAttribute('data-prr-quiet')) UI.kit.returnFocus(again); else again.focus({ preventScroll: true }); }
        else if (inResult) B.focusBack(key, 'ai');
      }
    });
    drawn.forEach((had, key) => { if (!seen.has(key)) { release(had.node); had.node.remove(); had.result?.remove(); had.pops?.remove(); if (had.label) had.label.remove(); drawn.delete(key); forgetAnnotations(key); gone(data!, key); } });
    together(fits);
    const barFits: PrrFit[] = [];
    // all read before any row is written, or the page is laid out once a thread
    const states = new Map(Array.from(threads.keys(), (card) => [card, A.resolve.state(card)]));
    // where each comment is, found once for all the rows: a search of the page for each thread stalls a long pull request
    const onPage = new Map<string, PrrOnPage>();
    rows.forEach((row, at) => { if (row && !onPage.has(row.node_id)) onPage.set(row.node_id, pages[at]!); });
    threads.forEach((last, card) => { const fitted = paintBar(ctx, data!, card, last.p, last.row, last.kind, states.get(card)!, onPage); if (fitted) barFits.push(fitted); });
    bars.forEach((bar, card) => { if (!threads.has(card)) dropBar(card); });
    A.resolve.coverAll(Array.from(bars, ([card, bar]) => [card, bar.offers]));
    together(barFits);
    const shown = [...drawn.values(), ...bars.values()].filter((d) => d.node.isConnected);
    return { comments: pages.length, blocks: new Set(shown.map((d) => d.node.dataset.prrBlock)).size };
  }
  // A comment deleted on GitHub leaves its file behind; a file GitHub unloads as you scroll takes its comments with it.
  // One comment has this done at most once in AGAIN_MS, so a comment that is only folded away cannot loop.
  // Those that go together are looked at together, for one read.
  const going = new Map<string, string>();      // node id -> its file
  let leaving: ReturnType<typeof setTimeout> | number = 0;
  function gone(data: PrrBlockData, key: string) {
    const row = data.comments.find((r) => r.node_id === key);
    if (!row || !row.path || Date.now() - (vanished.get(key) || 0) < AGAIN_MS) return;
    going.set(key, row.path);
    if (!leaving) leaving = setTimeout(() => {
      leaving = 0;
      const all = Array.from(going);
      going.clear();
      if (away || !last.data) return;
      const here = new Set(B.onPage().map((p) => match(last.data!, p)?.node_id));
      // a closed file takes its comments with it too
      const open = new Set(Array.from(new Set(all.map(([, path]) => path))).filter((path) => { const file = PRR.anchors.header.file(path); return !!file && !PRR.anchors.header.expander(file); }));
      const lost = all.filter(([id, path]) => open.has(path) && !here.has(id));
      lost.forEach(([id]) => vanished.set(id, Date.now()));
      if (lost.length) B.refresh();
    }, 300);
  }
  B.redraw = function () {
    if (away) return;
    paint();
    if (PRR.pageActions) PRR.pageActions.draw(last.ctx, last.data);
  };
  // the Actions bar and the strip alone, from the last data read
  B.redrawBar = function () { if (!away && PRR.pageActions) PRR.pageActions.draw(last.ctx, last.data); };
  const pageOf = (id: string) => (last.data ? B.onPage().find((p) => { const row = match(last.data!, p); return !!row && row.node_id === id; }) : null);
  // after a box closes or the block is redrawn: the block's button of that name, or else the comment's three dots
  B.focusBack = function (commentId: string, name: string) {
    const had = drawn.get(commentId);
    const find = (at: PrrDrawn | PrrBar | undefined) => (at && at.node.isConnected ? at.root.querySelector<HTMLElement>('[data-act="' + name + '"]:not(:disabled)') || at.pops?.shadowRoot?.querySelector<HTMLElement>(name === 'ai' ? '[data-acts]' : '[data-acts~="' + name + '"]') || null : null);
    let target = find(had) || find(Array.from(bars.values()).find((bar) => bar.id === commentId));
    if (!target) {
      const p = pageOf(commentId);
      const menu = p && p.comment ? C.kebab(p.comment) : null;
      target = menu && menu.button;
    }
    if (target) UI.kit.returnFocus(target);
  };

  B.apply = async function (ctx: PrrPageCtx) {
    if (self.PRR_SETTINGS) {
      try { editor = EDITOR.nameOf((await self.PRR_SETTINGS.read()).editor) || 'editor'; } catch (e) { editor = 'editor'; }
    }
    const mine = turn, key = keyOf(ctx);
    let data: PrrBlockData;
    // only the first read of a pull request is not waited for: after it there is something on the page
    if (held.key !== key) {
      // asked first, so an answer that is quick is what gets drawn
      refreshLater(ctx, false);
      if (early.key !== key) {
        const first = await firstDraw(ctx);
        if (mine !== turn) return { comments: 0, blocks: 0 };
        early = { key, data: first };
      }
      data = held.key === key ? held.data! : early.data!;
    } else {
      // drawn from what is held: a slow answer from GitHub holds nothing up, and the page is drawn again when it lands
      const late = !recent(key);
      if (late) whenSeen(ctx, false);
      data = held.data!;
      // read from the page: GitHub may have drawn more of it since
      if (data.partial) data.comments = fromPage(B.onPage()).comments;
      const strange = (known: PrrBlockData) => (known.partial ? [] : B.onPage().filter((p) => !match(known, p)).map((p) => p.nodeId || p.id));
      if (!late && !seeking && Date.now() - held.at > AGAIN_MS && strange(data).some((id) => !unmatched.has(id))) {
        seeking = true;
        read(ctx, true).then((fresh) => {
          if (mine !== turn) return;
          seeking = false;
          strange(fresh).forEach((id) => unmatched.add(id));
          PRR.loop.schedule();
        }, () => { if (mine === turn) seeking = false; });
      }
    }
    if (mine !== turn) return { comments: 0, blocks: 0 };
    last = { ctx, data };
    if (synced !== key && !data.partial) { synced = key; sync(); }
    away = false;
    const done = paint();
    if (PRR.pageActions) PRR.pageActions.draw(ctx, data);
    if (PRR.ai) PRR.ai.refresh(ctx);
    if (PRR.reply && !data.loading) PRR.reply.refresh(ctx);
    if (PRR.agent && !data.loading) { PRR.agent.open(ctx); PRR.agent.look(); }
    return data.loading ? Object.assign({ loading: true }, done) : done;
  };
  // A resolved thread must leave the unresolved count at once, so the comments are read again. GitHub's button is only listened to.
  const RESOLVE_MS = [1000, 3000];
  const resolvedNow = () => JSON.stringify(last.data ? last.data.comments.map((r) => r.resolved) : []);
  document.addEventListener('click', (e) => {
    if (away || PRR.isOff() || !last.ctx || !last.ctx.onFiles || !PRR.anchors.header.resolveButton(e.target as Element)) return;
    const before = resolvedNow(), mine = turn;
    setTimeout(async () => {
      if (mine !== turn) return;
      await B.refresh();
      if (resolvedNow() === before) setTimeout(() => { if (mine === turn) B.refresh(); }, RESOLVE_MS[1]);
    }, RESOLVE_MS[0]);
  }, true);
  B.state = () => ({ reviewed, current, data: last.data });
  B.ctx = () => last.ctx;
  B.saveStatus = saveStatus;
  B.refresh = async function () { if (last.ctx) { await read(last.ctx, true); B.redraw(); } return last.data; };
  // a run that added no comment still leaves a new review to read
  B.reviewEnded = function () { reviewKey = ''; return B.refresh(); };
  B.remove = function () {
    away = true;
    drawn.forEach((had) => { release(had.node); had.node.remove(); had.result?.remove(); had.pops?.remove(); if (had.label) had.label.remove(); });
    document.querySelectorAll('[data-prr-title]').forEach((n) => {
      n.setAttribute('title', n.getAttribute('data-prr-title')!);
      ['data-prr-title', 'data-prr-tip', 'tabindex'].forEach((name) => n.removeAttribute(name));
    });
    document.querySelectorAll('.prr-pill-tip').forEach((n) => n.remove());
    document.querySelectorAll('[data-prr-react]').forEach((n) => n.removeAttribute('data-prr-react'));
    drawn.clear();
    Array.from(annotations.keys()).forEach(forgetAnnotations);
    Array.from(bars.keys()).forEach(dropBar);
    if (PRR.reply) PRR.reply.remove();
    if (PRR.pageActions) PRR.pageActions.remove();
  };
  B.reset = function () { clearTimeout(syncTimer); synced = ''; turn++; reading = null; seeking = false; early = { key: '', data: null }; B.remove(); held = { key: '', at: 0, data: null }; reviewKey = ''; findings = new Map(); reviewed = false; current = false; clearTimeout(retry); clearTimeout(leaving); leaving = 0; going.clear(); failures = 0; stuck = owed = false; saves.clear(); refused.clear(); unsaved.clear(); unmatched.clear(); vanished.clear(); last = { ctx: null, data: null }; if (PRR.ai) PRR.ai.reset(); if (PRR.reply) PRR.reply.reset(); };

  // ---- the three-dot menu ---------------------------------------------------------------------------------------------------------

  // The comment a GitHub menu belongs to, and what the extension adds to that menu.
  B.hit = function (node: Node) {
    if (!last.data) return null;
    const p = B.onPage().find((x) => x.container.contains(node));
    const row = p && match(last.data, p);
    return row ? { comment: p.comment, row, finding: { id: String(row.node_id) } } : null;
  };
  PRR.actions = { items(hit: PrrHit) {
    const ctx = last.ctx, row = hit.row;
    const list = [];
    const flags: Partial<PrrAiFlags> = PRR.ai ? PRR.ai.flags() : {};
    if (flags.improve && row.pending && row.mine) list.push({ key: 'improve', label: 'Edit with agent', run: () => PRR.ai.rewrite(row.node_id) });
    // the helper finds your copy of the repository, so without it there is nothing to open
    if (row.path && last.data && !last.data.alone) list.push({ key: 'editor', label: 'Open in ' + (editor || 'editor'), run: () => {
      openInEditor(ctx!, row, document.activeElement as HTMLElement | null, (said, links = []) => {
        const had = drawn.get(row.node_id);
        if (!had) return;
        if (!had.node.isConnected) { const p = pageOf(row.node_id); if (p) { together([place(p, had.node, had.root)]); placeResult(p, had.node, had.result); } }
        const dismiss = links.length ? { label: 'Dismiss', onSelect: () => note.remove() } : null;
        const note = UI.notice.build(Object.assign({ action: dismiss }, said)).root;
        links.forEach((link) => note.querySelector('p')!.append(links.length > 1 ? el('br') : ' ', link));
        had.said.replaceChildren(note);
      });
    } });
    return list;
  } };
})(self.PRR);
