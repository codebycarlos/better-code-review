// Check with AI, Review new commits with AI, the bulk draft action and the points a review bot keeps in its summary.
// Nothing here posts anything.
interface Prr { reply: PrrReplyApi }
interface PrrReplyApi {
  comment(key: string, facts: any, viewer?: string | null): any;
  flags(): PrrReplyFlags;
  footer(row: PrrBlockRow): { draft: boolean; posted: boolean; check: boolean; shut: boolean };
  sig(row: PrrBlockRow): string;
  box(node: string): HTMLDivElement | null;
  draftAll(only?: string[]): Promise<void>;
  posted(): string[];
  commitWords(message?: string): { title: string; description: string };
  busy(node: string): boolean;
  stop(node: string): void;
  openPoints(all?: boolean): PrrPromptComment[];
  openPointKeys(): string[];
  failed(node: string): boolean;
  drawPoints(): void;
  reopenCheck(node: string): void;
  dismissCheck(node: string): void;
  check(node: string, bulk?: PrrReplyBulk): Promise<PrrReplyEnded>;
  checkAll(): Promise<void>;
  offers(): { newCommits: { count: number; forced: boolean } | null };
  refresh(next: PrrPageCtx): Promise<void>;
  remove(): void;
  reset(): void;
}
interface PrrReplyFlags { draft: boolean; check: boolean }
type PrrReplyEnded = 'answered' | 'failed' | undefined;
interface PrrReplyBulk { facts?: () => Promise<PrrReplyFactsReply> }
type PrrReplyRow = PrrBlockRow;
interface PrrBlockReply { reason?: string }
type PrrReplyData = PrrBlockData;
interface PrrReplySince {
  head: string; review?: unknown; new_commits: number; force_pushed?: boolean; since_command?: unknown;
  comments: Record<string, { newer_commits: number; newer_reply?: boolean } | undefined>;
}
interface PrrReplyFacts {
  id: string | number; path?: string; line?: number | null; start_line?: number | null; diff_hunk?: string; made_at?: string; missing?: string;
  thread: { author?: string | null; body?: string | null }[];
  commits?: { sha: string; message: string }[];
}
interface PrrReplyFactsReply { ok: boolean; facts: Record<string, PrrReplyFacts | undefined>; viewer?: string | null; head: string; message?: string }
interface PrrReplyAnswer { key: string; text?: string; error?: string; note?: string; answer?: string }
interface PrrReplyJob { ok: boolean; state?: string; detail?: string; job?: string; result?: any; [key: string]: any }
interface PrrReplyOutcome { results?: PrrReplyAnswer[]; problem?: PrrReplyProblem & { unsaved?: boolean } }
interface PrrReplyCheck extends PrrCheckState { job: string | null; jobState: string | null; token: number }
interface PrrReplyHeld {
  check: PrrReplyCheck | null; node: HTMLDivElement | null;
  body?: HTMLDivElement; said?: ReturnType<PrrKit['announcer']>; want?: string;
}
(function (PRR: Prr) {
  'use strict';
  if ((PRR as Partial<Prr>).reply) return;
  const UI = self.PRRUI;
  const { el, announcer } = UI.kit;
  const R = (PRR.reply = {} as PrrReplyApi);
  const ASK_AGAIN_MS = 60000, BATCH = 10;
  const BOT = /coderabbit|\[bot\]$|\bbot\b/i;
  const HIDDEN = /(nitpick|outside diff range|duplicate|additional) comments? \(\d+\)/i;

  let ctx: PrrPageCtx | null = null, available = { draft: false, check: false }, askedAt = 0, since: PrrReplySince | null = null;
  const held = new Map<string, PrrReplyHeld>();          // node id -> { check, node, body, said }

  const op = () => PRR.contract.op;

  // ---- the connected AI's jobs. GitHub is still read and written by the helper.
  const POLL_MS = 500;
  async function message(type: string, fields: object): Promise<PrrReplyJob> {
    try {
      return (await self.PRR_SWITCH.send(Object.assign({ v: PRR.contract.version, type: 'ai.' + type }, fields))) || { ok: false };
    } catch (e) { return { ok: false }; }
  }
  const client = () => ({
    async available() {
      const reply = await message('hello', {});
      const jobs = reply.ok && reply.ai && reply.ai.state === 'ready' ? reply.ai.jobs : [];
      if (reply.ok && reply.ai) PRR.agentName = reply.ai.state === 'ready' ? 'Agent' : '';
      return { draft: jobs.includes('reply'), check: jobs.includes('check') };
    },
    start: (job: string, comments: object[], head: string) => {
      const pr: { url: string; head_sha?: string } = { url: 'https://github.com/' + ctx!.owner + '/' + ctx!.repo + '/pull/' + ctx!.pr };
      const sha = head || PRR.anchors.head();
      if (/^[0-9a-f]{40}$/.test(sha)) pr.head_sha = sha;
      return message(job, { input: { pr, comments } });
    },
    cancel: (job: string | null) => message('cancel', { job }),
    // {results} or {problem}, or null once `stopped()` turns true
    async wait(job: string | undefined, { stopped, onState }: { stopped: () => boolean; onState?: (state: string) => void }): Promise<PrrReplyOutcome | null> {
      for (;;) {
        if (stopped()) return null;
        const reply = await message('job', { job });
        if (!reply.ok) return { problem: failure(reply) };
        if (reply.state === 'done') return reply.result.ok ? { results: reply.result.output.results } : { problem: failure(reply.result) };
        if (onState) onState(reply.state!);
        await new Promise((done) => setTimeout(done, document.hidden ? 5000 : POLL_MS));
      }
    }
  });
  const only = (results: PrrReplyAnswer[], key: string): PrrReplyAnswer => results.find((r) => r.key === key) || { error: 'The agent gave no answer for this comment. Try again.' } as PrrReplyAnswer;
  // a comment as the adapter takes it, from what the helper read about its thread
  function commentFrom(key: string, facts: PrrReplyFacts, viewer?: string | null) {
    const out: { key: string; start_line?: number | null; [field: string]: unknown; thread: { author: string; mine: boolean; body: string }[] } = { key, id: facts.id, path: facts.path, line: facts.line, made_at: facts.made_at, diff_hunk: facts.diff_hunk,
      thread: facts.thread.map((c) => ({ author: c.author || 'unknown', mine: !!viewer && c.author === viewer, body: c.body || '' })) };
    // the person's notes to their agent: what is saved for the comment
    // annotations on any comment of the same thread count, not only the one the action was run from
    const row = rowOf(key), rows = !row ? [] : row.thread ? data()!.comments.filter((r) => r.thread === row.thread) : [row];
    const saved = rows.map((r) => (data()!.data[r.node_id] || {}).request || '');
    out.annotations = saved.filter(Boolean).join('\n\n') || null;
    if (facts.line) out.start_line = facts.start_line;
    return out;
  }
  R.comment = commentFrom;
  const place = (more?: object) => Object.assign({ owner: ctx!.owner, repo: ctx!.repo, pr: ctx!.pr }, more);
  const data = (): PrrReplyData | null => PRR.block.state().data;
  const back = (node: string, name: string) => { if (PRR.block.focusBack) PRR.block.focusBack(node, name); };
  const rowOf = (node: string) => (data() ? data()!.comments.find((r) => r.node_id === node) : null);
  const helper = () => !!data() && !data()!.partial;
  const isOpen = () => helper() && data()!.state === 'open';

  R.flags = () => {
    const live = helper() && !PRR.isOff();
    return { draft: live && available.draft, check: live && available.check };
  };

  function entry(node: string): PrrReplyHeld {
    if (!held.has(node)) held.set(node, { check: null, node: null });
    return held.get(node)!;
  }
  function savedAnswer(node: string) {
    const ai = ctx && data() && (data()!.data[node] || {}).ai;   // drawn before refresh has said which pull request
    return ai ? Object.assign({}, ai, { old: !!since && since.head !== ai.sha, url: 'https://github.com/' + ctx!.owner + '/' + ctx!.repo + '/commit/' + ai.sha }) : null;
  }

  // closed by you, or already on screen in the agent's result box
  const hidden = (node: string) => dismissed(node) || !!PRR.agent?.checking(node);

  // ---- which comments -------------------------------------------------------------------------------------------------------------

  const lastPosted = (row: PrrReplyRow) => data()!.comments.filter((r) => r.thread === row!.thread && !r.pending).pop() || row;
  // Addressed ones too: the mark is private, so the reviewer still waits for an answer.
  // A comment with no line has no thread to reply in.
  const waiting = () => (helper() ? PRR.block.waiting(data()!).filter((r) => r.thread) : []);
  // Where a draft can go: the last comment of each unresolved thread that holds someone else's, on a closed pull request,
  // after a bot and after your own reply too
  function draftable(): PrrReplyRow[] {
    if (!helper()) return [];
    const kinds = PRR.block.kinds(data()!);
    const theirs = new Set(data()!.comments.filter((r) => !r.pending && !r.mine).map((r) => r.thread));
    return data()!.comments.filter((r) => r.thread && !r.pending && !r.resolved && kinds.get(r.node_id) !== 'earlier' && theirs.has(r.thread));
  }
  // the comment that opened each unresolved thread, when it is yours
  function submitted(): PrrReplyRow[] {
    if (!helper()) return [];
    const first = new Map<string, PrrReplyRow>();
    data()!.comments.forEach((r) => { if (r.thread && !first.has(r.thread)) first.set(r.thread, r); });
    return Array.from(first.values()).filter((r) => r.mine && !r.pending && !r.resolved);
  }
  // marked Addressed or resolved, with no reply since
  const doneWith = (row: PrrReplyRow) => { const at = self.PRR_TRACKING.stateOf(data()!, row); return at.done && !at.newReply; };
  const factsOfRow = (row: PrrReplyRow) => (since ? since.comments[String(row.id)] : null);
  const isNewer = (row: PrrReplyRow) => { const f = factsOfRow(row); return !!f && (f.newer_commits > 0 || f.newer_reply === true); };

  // Which rows wait for a reply and which are yours to check, worked out once for one drawing, not once a row
  let sorted: { mine: Set<string>; drafts: Set<string> } | null = null;
  function sort() {
    if (!sorted) {
      sorted = { mine: new Set(submitted().map((r) => r.node_id)), drafts: new Set(draftable().map((r) => r.node_id)) };
      queueMicrotask(() => { sorted = null; });
    }
    return sorted;
  }

  R.footer = function (row: PrrReplyRow) {
    const flags = R.flags(), at = held.get(row.node_id);
    const mine = sort().mine.has(row.node_id);
    return {
      draft: flags.draft && sort().drafts.has(row.node_id),
      posted: mine, check: mine && flags.check && isNewer(row) && !(at && at.check && at.check.running),
      // a check you closed: it can be read again without another run
      shut: mine && flags.check && dismissed(row.node_id) && !(at && at.check)
    };
  };
  // not the head itself: it lands after the first draw, and a block drawn again closes its open menu
  R.sig = (row: PrrReplyRow) => JSON.stringify([R.footer(row), !!R.box(row.node_id), !!savedAnswer(row.node_id)?.old]);

  // the part that goes under the comment, the same element from one drawing of the block to the next
  R.box = function (node: string) {
    const at = held.get(node);
    const saved = R.flags().check && !!savedAnswer(node) && !hidden(node);
    if (!at && !saved) return null;
    const have = entry(node);
    if (!(R.flags().check && (have.check || saved))) return null;
    if (!have.node) make(node);
    fill(node);
    return have.node;
  };
  function make(node: string) {
    const at = held.get(node)!;
    at.said = announcer();
    at.body = el('div', {});
    at.node = el('div', { class: 'prr-ai-box' }, at.body, at.said.node);
  }
  function fill(node: string) {
    const at = held.get(node)!;
    const on = R.flags().check;
    const answer = on && !hidden(node) ? (at.check && at.check.running ? null : savedAnswer(node)) : null;
    const about = rowOf(node), folded = !!about && doneWith(about);
    const check = on && (at.check || answer) ? Object.assign({ running: false, problem: null }, at.check, { answer, folded }) : null;
    const want = JSON.stringify(check);
    if (at.want === want) return;
    at.want = want;
    const where = at.node!.getRootNode() as ShadowRoot;
    const active = where.activeElement as HTMLElement | null;
    const focused = active && at.body!.contains(active) ? active.dataset.at : null;
    at.body!.replaceChildren(...(check ? [el('div', { 'data-kind': 'check' }, UI.replyPanel.check(Object.assign({ agent: PRR.agentName }, check), { cancel: () => cancelCheck(node), dismiss: () => dismissCheck(node), prefs: openPreferences, again: () => R.check(node) }))] : []));
    if (focused !== null) {
      const next = at.body!.querySelector<HTMLElement>('[data-at="' + focused + '"]:not(:disabled)') || at.body!.querySelector<HTMLElement>('button:not(:disabled):not([data-at="close"])');
      if (next) next.focus({ preventScroll: true });
    }
  }
  // Many comments at once: each box is brought up to date, then the page is drawn once for them all. What is said, and where the
  // keyboard goes, waits for that. `lazy`: answers that come one by one share the drawing of those that come with them.
  let depth = 0, owed = false, flushing: ReturnType<typeof setTimeout> | undefined;
  let after: (() => void)[] = [];
  function flush() {
    clearTimeout(flushing);
    flushing = undefined;
    if (owed) { owed = false; PRR.block.redraw(); }
    const next = after;
    after = [];
    next.forEach((then) => then());
  }
  function atOnce<T>(job: () => T): T {
    depth += 1;
    try { return job(); } finally { depth -= 1; if (!depth) flush(); }
  }
  const drawnThen = (then: () => void) => { if (depth || flushing) after.push(then); else then(); };
  function draw(node: string, lazy = false) {
    const at = held.get(node);
    if (!at) return;
    if (!at.node) make(node);
    fill(node);
    owed = true;
    if (lazy && !depth) flushing = flushing || setTimeout(flush);
    else if (!depth) flush();
  }
  function focusOn(node: string, name: string) {
    const at = held.get(node);
    const target = at && at.body && at.body.querySelector<HTMLElement>('[data-at="' + name + '"]');
    if (target) target.focus();
  }
  const say = (node: string, words: string) => { const at = held.get(node); if (at && at.said) at.said.say(words); };

  const openPreferences = () => self.PRR_SWITCH.send({ v: PRR.contract.version, type: PRR.contract.message.OPEN_OPTIONS, section: 'h-ai' });

  function failure(reply: PrrReplyJob): PrrReplyProblem {
    if (reply.state === 'timeout') return { tone: 'error', text: 'The agent took too long. Try again.' };
    const detail = String(reply.detail || '');
    return { tone: 'error', text: detail || UI.errors.words(reply), prefs: UI.errors.inPreferences(reply.state) };
  }

  R.draftAll = async function (only?: string[]) {
    const here = ctx, halts = PRR.agent.halts();
    await PRR.block.refresh();
    if (!here || !PRR.block.on(here) || PRR.agent.halts() !== halts) return;
    const list = PRR.block.toDraft(data()!).filter((r) => r.thread).map((row) => row.node_id).filter((node) => !only || only.includes(node));
    await Promise.all(Array.from({ length: Math.ceil(list.length / BATCH) }, (_, n) => PRR.agent.start('draft', list.slice(n * BATCH, (n + 1) * BATCH))));
  };

  // ---- is it addressed ------------------------------------------------------------------------------------------------------------

  // the check results you closed, by the commit each was about
  const HIDDEN_KEY = 'prr.checksClosed';
  let closedChecks: Record<string, string> = {};
  const closedName = (node: string) => ctx!.owner + '/' + ctx!.repo + '#' + ctx!.pr + ':' + node;
  const dismissed = (node: string) => { const a = savedAnswer(node); return !!a && !!ctx && closedChecks[closedName(node)] === a.sha; };
  function remember(node: string, sha: string | null) {
    if (sha) closedChecks[closedName(node)] = sha;
    else if (closedChecks[closedName(node)]) delete closedChecks[closedName(node)];
    else return;
    closedChecks = Object.fromEntries(Object.entries(closedChecks).slice(-500));
    if (!self.PRR_SWITCH.gone()) chrome.storage.local.set({ [HIDDEN_KEY]: closedChecks });
  }
  function dismissCheck(node: string) {
    const a = savedAnswer(node);
    if (a) remember(node, a.sha);
    entry(node).check = null;
    draw(node);
    back(node, a ? 'check-show' : 'check');
  }

  R.dismissCheck = dismissCheck;

  R.reopenCheck = function (node: string) {
    remember(node, null);
    entry(node);
    draw(node);
    focusOn(node, 'close');
  };

  function cancelCheck(node: string) {
    const state = held.get(node)!.check!;
    state.token++;
    if (state.job) client().cancel(state.job);
    held.get(node)!.check = null;
    draw(node);
    back(node, 'check');
  }

  const checked = new Map<string, number>();       // node id -> the last reply in its thread when it was last checked

  // `bulk`, from "check all": {facts()}. Answers 'answered', 'failed' or nothing.
  // a commit message as the commit block takes it: the first line, then the rest
  R.commitWords = (message?: string) => {
    const [title = '', ...rest] = String(message || '').split('\n');
    return { title: title.slice(0, 200), description: rest.join('\n').trim().slice(0, 4000) };
  };
  R.check = async function (node: string, bulk?: PrrReplyBulk) {
    const at = entry(node);
    if (at.check && at.check.running) return;
    remember(node, null);
    const state: PrrReplyCheck = (at.check = { running: true, started: Date.now(), job: null, jobState: null, problem: null, token: 0 });
    const stale = () => !held.has(node) || held.get(node)!.check !== state || state.token !== 0;
    let ended: PrrReplyEnded;
    const inCheck = () => { const box = at.body!.querySelector('[data-kind="check"]'); return !!box && box.contains((at.node!.getRootNode() as ShadowRoot).activeElement); };
    const stop = (more: { problem?: PrrReplyProblem }) => { const held = !!at.node && inCheck(); Object.assign(state, { running: false }, more); ended = more.problem ? 'failed' : 'answered'; draw(node, !!bulk); drawnThen(() => { if (!more.problem) say(node, 'Check ready'); if (held && !inCheck()) back(node, 'check'); }); };
    draw(node, !!bulk);
    drawnThen(() => say(node, 'Agent is checking what changed'));
    if (!bulk) focusOn(node, 'cancel');
    const row = rowOf(node);
    if (!row) return;
    const last = lastPosted(row).id;
    let got: PrrReplyFactsReply | null = bulk ? await bulk.facts!() : null;
    // a group too large to read in one go is asked for one at a time
    const whole = got && got.ok && (got as unknown as PrrReplyFactsReply).facts[String(row.id)];
    if (!got || (whole && /too much to read/i.test(whole.missing || ''))) got = await PRR.block.ask(op().REPLY_FACTS, place({ comment_ids: [row.id] })) as unknown as PrrReplyFactsReply;
    if (stale()) return;
    const facts = got!.ok ? got!.facts[String(row.id)] : null;
    if (!facts || facts.missing) { stop({ problem: { tone: 'error', text: (facts && facts.missing) || got!.message || UI.errors.words(got! as unknown as PrrBlockReply) } }); return ended; }
    const job = async (): Promise<PrrReplyOutcome | null> => {
      if (stale()) return null;
      const sent = await client().start('check', [commentFrom(node, facts, got!.viewer)], got!.head);
      if (!sent.ok) return { problem: failure(sent) };
      if (stale()) { client().cancel(sent.job!); return null; }
      state.job = sent.job!;
      state.jobState = sent.state!;
      return client().wait(sent.job, { stopped: stale, onState: (now: string) => { state.jobState = now; } });
    };
    const reply = await job();
    if (!reply || stale()) return;
    if (reply.problem) { stop({ problem: reply.problem }); return ended; }
    const answer = only(reply.results!, node);
    if (answer.error) { stop({ problem: { tone: 'error', text: answer.error } }); return ended; }
    const saved = await PRR.block.save(ctx!, { node_id: node }, { ai: { answer: answer.answer!, why: answer.text || '', sha: got!.head,
      ...R.commitWords((facts.commits || []).find((c) => c.sha === got!.head)?.message) } });
    if (saved) checked.set(node, last as number);
    stop(saved ? {} : { problem: { tone: 'error', text: 'The agent answered, but it could not be saved. Try again.' } });
    return ended;
  };

  // every posted comment, anyone's, resolved ones too: Resolved does not show that the point was met
  const posted = () => {
    const first = new Map<string, PrrReplyRow>();
    if (helper()) data()!.comments.forEach((r) => { if (r.thread && !first.has(r.thread)) first.set(r.thread, r); });
    return Array.from(first.values()).filter((r) => !r.pending);
  };
  // and every point of a bot's summary
  R.posted = () => posted().map((r) => r.node_id).concat(pointKeys());
  // what a bulk run waits for, and its Stop
  R.failed = (node: string) => !!held.get(node)?.check?.problem;
  R.busy = (node: string) => !!held.get(node)?.check?.running;
  R.stop = (node: string) => { if (held.get(node)?.check?.running) cancelCheck(node); };
  const pointKeys = (open?: boolean) => {
    const out: string[] = [];
    document.querySelectorAll('.js-comment-body').forEach((body) => {
      if (BOT.test(authorOf(body))) pointsIn(body).forEach((point) => { const key = pointKey(body, point); if (!open || !pointStatus(key)) out.push(key); });
    });
    return out;
  };
  R.openPointKeys = () => pointKeys(true);
  R.drawPoints = () => { if (ctx && data()) drawPoints(); };
  R.openPoints = (all?: boolean) => {
    const out: PrrPromptComment[] = [];
    document.querySelectorAll('.js-comment-body').forEach((body) => {
      const author = authorOf(body);
      if (!BOT.test(author)) return;
      pointsIn(body).forEach((point) => {
        if (all || !pointStatus(pointKey(body, point))) out.push({ path: point.path, line: point.line, author, mine: false, body: [point.title, point.more].filter(Boolean).join('\n\n'), replies: [] });
      });
    });
    return out;
  };
  R.checkAll = async function () {
    const every = posted();
    // a check of your own reads its replies; anyone else's comment, and a summary's point, goes to the agent as it is
    const rest = every.filter((row) => !row.mine).map((row) => row.node_id).concat(pointKeys());
    const rows = every.filter((row) => row.mine).filter((row) => { const at = held.get(row.node_id); return !(at && at.check && at.check.running); });
    if (elsewhere) elsewhere.remove();
    const groups = new Map<string, () => Promise<PrrReplyFactsReply>>();
    for (let at = 0; at < rows.length; at += BATCH) {
      const list = rows.slice(at, at + BATCH);
      let read: Promise<PrrReplyFactsReply> | null = null;
      const facts = (): Promise<PrrReplyFactsReply> => (read = read || PRR.block.ask(op().REPLY_FACTS, place({ comment_ids: list.map((r) => r.id) })) as unknown as Promise<PrrReplyFactsReply>);
      list.forEach((r) => groups.set(r.node_id, facts));
    }
    const here = ctx;
    const others = Array.from({ length: Math.ceil(rest.length / BATCH) }, (_, n) => PRR.agent.start('check', rest.slice(n * BATCH, (n + 1) * BATCH)));
    const ended = await Promise.all(atOnce(() => rows.map((row) => R.check(row.node_id, { facts: groups.get(row.node_id) }))));
    await Promise.all(others);
    if (here && PRR.block.on(here)) tellElsewhere(rows, ended);
  };

  // answers on comments GitHub has not drawn here would otherwise show nowhere
  let elsewhere: HTMLElement | null = null;
  function tellElsewhere(rows: PrrReplyRow[], ended: PrrReplyEnded[]) {
    const drawn = PRR.block.onPage();
    const hidden = (row: PrrReplyRow) => !drawn.some((p) => p.nodeId === row.node_id || p.id === String(row.id));
    const count = (kind: PrrReplyEnded) => rows.filter((row, i) => ended[i] === kind && hidden(row)).length;
    const answers = count('answered'), failed = count('failed');
    const slot = PRR.anchors.header.actions();
    if ((!answers && !failed) || !slot) return;
    const words = [answers ? UI.kit.plural(answers, 'answer is', 'answers are') : '', failed ? UI.kit.plural(failed, 'check that failed is', 'checks that failed are') : '']
      .filter(Boolean).join(' and ');
    const link = el('a', { href: 'https://github.com/' + ctx!.owner + '/' + ctx!.repo + '/pull/' + ctx!.pr }, 'See Conversation');
    elsewhere = UI.shadow('div', 'prr-page-actions', el('p', { role: 'status' }, words + ' on comments not shown here. ', link)).host;
    elsewhere.dataset.prrElsewhere = '';
    slot.parent.insertBefore(elsewhere, slot.before);
  }

  // ---- what Actions and the button beside it offer -----------------------------------------------------------------------------------

  R.offers = function () {
    const moved = !!since && !!since.review && (since.new_commits > 0 || since.force_pushed === true);
    return { newCommits: isOpen() && moved && since!.since_command ? { count: since!.new_commits, forced: since!.force_pushed === true } : null };
  };

  // ---- points a code review bot keeps inside its summary -----------------------------------------------------------------------------

  const clean = (node: Node) => (node.textContent || '').replace(/\s+/g, ' ').trim();
  function pointsIn(body: Element) {
    const out: { path: string; line: number; where: string; title: string; more: string }[] = [];
    body.querySelectorAll('details').forEach((group) => {
      const head = group.querySelector(':scope > summary');
      if (!head || !HIDDEN.test(clean(head))) return;
      group.querySelectorAll('details').forEach((file) => {
        const name = file.querySelector(':scope > summary');
        const path = name ? clean(name).replace(/\s*\(\d+\)$/, '') : '';
        file.querySelectorAll('p').forEach((p) => {
          const first = p.firstElementChild;
          const line = first && first.tagName === 'CODE' ? /^(\d+)(-\d+)?$/.exec(clean(first)) : null;
          if (!line || p.closest('details') !== file) return;
          const strong = p.querySelector('strong');
          const next = p.nextElementSibling;
          const title = strong ? clean(strong) : clean(p).replace(/^[\d-]+:\s*/, '');
          out.push({ path, line: Number(line[1]), where: path + ':' + line[1], title, more: next && next.tagName === 'P' ? clean(next) : '' });
        });
      });
    });
    return out;
  }
  function authorOf(body: Element) {
    const card = body.closest('.timeline-comment, .review-comment, .js-comment-container, [id^="pullrequestreview-"], [id^="issuecomment-"]');
    const link = card && card.querySelector('a.author');
    return link ? clean(link) : '';
  }
  // A summary point has no GitHub id. It is kept under the bot's comment, its file and its line, hashed: a new line is a new point.
  function pointKey(body: Element, point: { path: string; line: number }) {
    const card = body.closest('[id^="pullrequestreview-"], [id^="issuecomment-"]') || body.closest('[id]');
    const hash = (seed: number) => {
      let h = seed;
      for (const c of (card ? card.id : '') + '\n' + point.path + '\n' + point.line) h = Math.imul(h ^ c.codePointAt(0)!, 16777619) >>> 0;
      return h.toString(16).padStart(8, '0');
    };
    return 'point:' + hash(2166136261) + hash(84696351);
  }
  const pointStatus = (key: string) => (data() && (data()!.data[key] || {}).status) || null;
  function copyPoint(point: ReturnType<typeof pointsIn>[number], author: string, kind: PrrCopyKind) {
    const about = { repo: ctx!.owner + '/' + ctx!.repo, pr: ctx!.pr,
      comments: [{ path: point.path, line: point.line, author, mine: false, body: [point.title, point.more].filter(Boolean).join('\n\n'), replies: [] }] };
    return self.PRR_SETTINGS.read().then((held) => navigator.clipboard.writeText(self.PRR_PROMPTS.build(kind as PrrPromptKind, about, held.prompts))).then(() => true, () => false);
  }
  function drawPoints() {
    document.querySelectorAll('.js-comment-body').forEach((body) => {
      const at = (body.tagName === 'TD' && body.closest('table')) || body;
      const drawn = at.parentElement!.querySelector<HTMLElement>(':scope > [data-prr-points]');
      const author = authorOf(body);
      if (!BOT.test(author)) return;
      const list = pointsIn(body);
      if (!list.length) return;
      // drawn again when a status was saved somewhere else
      const keys = list.map((point) => pointKey(body, point));
      if (PRR.agent) list.forEach((point, n) => PRR.agent.point(keys[n]!, { title: point.title, more: point.more, path: point.path, line: point.line, author }));
      const stateOf = () => JSON.stringify([PRR.agentName || '', !!(PRR.agent && R.flags().check), !!(PRR.agent && PRR.agent.addressing()),
        ...keys.map((key) => [pointStatus(key), PRR.agent ? PRR.agent.sig(key) : 0])]);
      const held = stateOf();
      if (drawn && drawn.dataset.prrPoints === held) return;
      const made = UI.shadow('div', 'prr-block', UI.replyPanel.points(list as (typeof list[number] & PrrPoint)[], {
        agent: PRR.agentName || '',
        setup: openPreferences,
        copy: (point: typeof list[number] & PrrPoint, kind: PrrCopyKind) => copyPoint(point, author, kind),
        status: (point) => pointStatus(pointKey(body, point)),
        run: PRR.agent && R.flags().check ? (point: typeof list[number] & PrrPoint, kind: PrrCopyKind) => {
          const key = pointKey(body, point);
          if (kind === 'address') PRR.agent.address([key]); else PRR.agent.start(kind, [key]);
        } : null,
        busy: (point) => !!(PRR.agent && PRR.agent.busy(pointKey(body, point))),
        addressing: !!(PRR.agent && PRR.agent.addressing()),
        result: (point) => (PRR.agent ? PRR.agent.box(pointKey(body, point)) : null),
        set: async (point, status) => {
          const key = pointKey(body, point);
          const saved = await PRR.block.save(ctx!, { node_id: key }, { status });
          if (saved) made.host.dataset.prrPoints = stateOf();
          return saved;
        }
      }));
      made.host.dataset.prrPoints = held;
      if (drawn) {
        const focused = UI.rootOf(drawn)!.activeElement?.getAttribute('aria-label');
        made.root.querySelector('details')!.open = !!UI.rootOf(drawn)!.querySelector('details')!.open;
        drawn.replaceWith(made.host);
        if (focused) Array.from(made.root.querySelectorAll('button')).find((b) => b.getAttribute('aria-label') === focused)?.focus({ preventScroll: true });
      } else at.after(made.host);
    });
  }

  // ---- reading ----------------------------------------------------------------------------------------------------------------------

  // What the answers are about: they are asked for again when this changes, and now and then for commits pushed since. The same
  // comments read again change nothing. An answer that failed is asked for again sooner.
  const LOAD_MS = 300000, LOAD_FAILED_MS = 60000;
  let loadedFor = '', loadAt = 0, loads = 0, read: { data: PrrReplyData | null; about: string } = { data: null, about: '' };
  // commits may have been pushed while you were away
  document.addEventListener('visibilitychange', () => { if (!document.hidden) loadAt = Math.min(loadAt, Date.now()); });
  function aboutNow(now: PrrReplyData) {
    if (read.data !== now) read = { data: now, about: JSON.stringify([now.state, now.ai, now.comments]) };
    return PRR.anchors.head() + read.about;
  }
  async function load(now: PrrReplyData) {
    const mine = ++loads;
    const found = await PRR.block.ask(op().CHANGES_CHECK, place({ comment_ids: submitted().map((r) => r.id) }));
    // asked again since, or another pull request is open by now
    if (mine !== loads) return;
    loadAt = Date.now() + (found.ok ? LOAD_MS : LOAD_FAILED_MS);
    since = found.ok ? found as unknown as PrrReplySince : null;
    PRR.block.redraw();
  }

  R.refresh = async function (next: PrrPageCtx) {
    ctx = next;
    try { closedChecks = (await chrome.storage.local.get(HIDDEN_KEY))[HIDDEN_KEY] as Record<string, string> || {}; } catch (e) { /* shown again */ }
    const before = JSON.stringify([available, PRR.agentName]);
    if ((draftable().length || submitted().length) && Date.now() - askedAt > ASK_AGAIN_MS && !(askedAt && document.hidden)) {
      askedAt = Date.now();
      available = await client().available();
    }
    if (ctx !== next) return;
    if (PRR.isOff()) return;
    drawPoints();
    if (before !== JSON.stringify([available, PRR.agentName])) { loadedFor = ''; PRR.block.redraw(); }
    if (!helper()) return;
    const about = aboutNow(data()!);
    if (loadedFor === about && (Date.now() < loadAt || document.hidden)) return;
    loadedFor = about;
    loadAt = Date.now() + LOAD_MS;
    await load(data()!);
  };
  R.remove = () => document.querySelectorAll('[data-prr-points], [data-prr-elsewhere]').forEach((n) => n.remove());
  R.reset = function () {
    R.remove();
    held.forEach((at) => { if (at.check && at.check.running) at.check.token++; });
    held.clear();
    checked.clear();
    available = { draft: false, check: false };
    since = null; loadedFor = ''; loads++; read = { data: null, about: '' }; ctx = null; askedAt = 0;
  };
})(self.PRR);
