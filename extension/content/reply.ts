// Draft reply with AI, the drafts your coding session saved, Check with AI and Review new commits with AI.
// Reply is the one thing here that others see. It goes only from a real press of that button, and is never sent again by itself.
interface Prr { reply: PrrReplyApi }
interface PrrReplyApi {
  comment(key: string, facts: any, viewer?: string | null): any;
  flags(): PrrReplyFlags;
  footer(row: PrrBlockRow): { draft: boolean; saved: boolean; posted: boolean; check: boolean; shut: boolean };
  sig(row: PrrBlockRow): string;
  /** The drafts an AI agent changed: a box with nothing unsaved is read again */
  synced(nodes: string[]): void;
  box(node: string): HTMLDivElement | null;
  draft(node: string): void;
  draftAll(only?: string[]): Promise<void>;
  posted(): string[];
  busy(node: string): boolean;
  stop(node: string): void;
  openPoints(): PrrPromptComment[];
  openPointKeys(): string[];
  failed(node: string): boolean;
  drawPoints(): void;
  reopenCheck(node: string): void;
  check(node: string, bulk?: PrrReplyBulk): Promise<PrrReplyEnded>;
  checkAll(all?: boolean): Promise<void>;
  offers(): PrrReplyOffers;
  refresh(next: PrrPageCtx): Promise<void>;
  remove(): void;
  reset(): void;
}
interface PrrReplyOffers { drafts: number; checks: number; moved: boolean; pushedSinceComments: boolean; newCommits: { count: number; forced: boolean } | null }
interface PrrReplyFlags { draft: boolean; check: boolean; improve: boolean }
type PrrReplyEnded = 'answered' | 'failed' | undefined;
interface PrrReplyBulk { facts?: () => Promise<PrrReplyFactsReply> }
type PrrReplyRow = PrrBlockRow;
interface PrrBlockReply { reason?: string; drafts?: Record<string, { text: string }> }
type PrrReplyData = PrrBlockData;
interface PrrReplySince {
  head: string; review?: unknown; new_commits: number; force_pushed?: boolean; since_command?: unknown;
  comments: Record<string, { newer_commits: number; newer_reply?: boolean } | undefined>;
}
interface PrrReplyFacts {
  id: string | number; path?: string; line?: number | null; start_line?: number | null; diff_hunk?: string; made_at?: string; missing?: string; notes?: string;
  thread: { author?: string | null; body?: string | null }[];
  commits?: { sha: string; message: string }[];
}
interface PrrReplyFactsReply { ok: boolean; facts: Record<string, PrrReplyFacts | undefined>; viewer?: string | null; head: string; message?: string }
interface PrrReplyAnswer { key: string; text?: string; error?: string; view?: string; proof?: { sha: string; path: string; line?: number; end_line?: number }[]; note?: string; answer?: string }
interface PrrReplyJob { ok: boolean; state?: string; detail?: string; job?: string; result?: any; [key: string]: any }
interface PrrReplyOutcome { results?: PrrReplyAnswer[]; problem?: PrrReplyProblem & { unsaved?: boolean } }
interface PrrReplyDraft extends Omit<PrrDraftState, 'undo' | 'problem' | 'text'> {
  text: string; drawn: string; undo: string | null; ran: boolean; job: string | null; jobState?: string | null; edited: boolean;
  problem: (PrrReplyProblem & { unsaved?: boolean }) | null;
  wrote: string | null; token: number; timer: ReturnType<typeof setTimeout> | 0; hidden: boolean; action?: string; bulk?: boolean;
  stored: string; saving: Promise<void>;   // what this tab last knew to be kept, and its writes in order
}
interface PrrReplyCheck extends PrrCheckState { job: string | null; jobState: string | null; token: number }
interface PrrReplyHeld {
  draft: PrrReplyDraft | null; check: PrrReplyCheck | null; node: HTMLDivElement | null;
  body?: HTMLDivElement; said?: ReturnType<PrrKit['announcer']>; want?: string;
}
type PrrReplyReady = PrrReplyItem & { facts: PrrReplyFacts };
type PrrReplyItem = { row: PrrReplyRow; state: PrrReplyDraft; token: number; facts?: PrrReplyFacts };
(function (PRR: Prr) {
  'use strict';
  if ((PRR as Partial<Prr>).reply) return;
  const UI = self.PRRUI;
  const { el, announcer } = UI.kit;
  const R = (PRR.reply = {} as PrrReplyApi);
  const ASK_AGAIN_MS = 60000, BATCH = 10, SAVE_AFTER_MS = 600;
  const BOT = /coderabbit|\[bot\]$|\bbot\b/i;
  const HIDDEN = /(nitpick|outside diff range|duplicate|additional) comments? \(\d+\)/i;

  let ctx: PrrPageCtx | null = null, available = { draft: false, check: false, improve: false }, askedAt = 0, since: PrrReplySince | null = null;
  const held = new Map<string, PrrReplyHeld>();          // node id -> { draft, check, node, body, said }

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
      if (reply.ok && reply.ai) PRR.agentName = reply.ai.state === 'ready' ? reply.ai.name || '' : '';
      return { draft: jobs.includes('reply'), check: jobs.includes('check'), improve: jobs.includes('improve') };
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
    // the person's notes to their agent: what is saved for the comment, and what was typed in its reply box
    out.annotations = [(data() && (data()!.data[key] || {}).request) || '', facts.notes || ''].filter(Boolean).join('\n\n') || null;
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
    return { draft: live && available.draft, check: live && available.check, improve: live && available.improve };
  };

  function entry(node: string): PrrReplyHeld {
    if (!held.has(node)) held.set(node, { draft: null, check: null, node: null });
    return held.get(node)!;
  }
  // a draft is shown even with no AI command: a session's saved draft still waits
  const shows = (at: PrrReplyHeld) => ({ draft: !!at.draft && !at.draft.hidden, check: R.flags().check });

  function savedAnswer(node: string) {
    const ai = data() && (data()!.data[node] || {}).ai;
    return ai ? Object.assign({}, ai, { old: !!since && since.head !== ai.sha, url: 'https://github.com/' + ctx!.owner + '/' + ctx!.repo + '/commit/' + ai.sha }) : null;
  }

  // ---- which comments -------------------------------------------------------------------------------------------------------------

  const lastPosted = (row: PrrReplyRow) => data()!.comments.filter((r) => r.thread === row!.thread && !r.pending).pop() || row;
  // Addressed ones too: the mark is private, so the reviewer still waits for an answer.
  // A comment with no line has no thread to reply in.
  const waiting = () => (isOpen() ? PRR.block.waiting(data()!).filter((r) => r.thread) : []);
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
    if (!isOpen()) return [];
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
      draft: flags.draft && !(at && at.draft && !at.draft.hidden) && sort().drafts.has(row.node_id),
      saved: !!(at && at.draft && at.draft.hidden),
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
    const saved = R.flags().check && !!savedAnswer(node) && !dismissed(node);
    if (!at && !saved) return null;
    const have = entry(node);
    const show = shows(have);
    if (!show.draft && !(show.check && (have.check || saved))) return null;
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
    const show = shows(at);
    const answer = show.check && !dismissed(node) ? (at.check && at.check.running ? null : savedAnswer(node)) : null;
    const about = rowOf(node), folded = !!about && doneWith(about);
    const check = show.check && (at.check || answer) ? Object.assign({ running: false, problem: null }, at.check, { answer, folded }) : null;
    const want = JSON.stringify([show.draft && Object.assign({}, at.draft, { text: at.draft!.drawn }), check, R.flags().draft]);
    if (at.want === want) return;
    at.want = want;
    const where = at.node!.getRootNode() as ShadowRoot;
    const active = where.activeElement as HTMLElement | null;
    const focused = active && at.body!.contains(active) ? [active.closest<HTMLElement>('[data-kind]')!.dataset.kind, active.dataset.at] : null;
    const parts: HTMLDivElement[] = [];
    if (check) parts.push(el('div', { 'data-kind': 'check' }, UI.replyPanel.check(Object.assign({ agent: PRR.agentName }, check), { cancel: () => cancelCheck(node), dismiss: () => dismissCheck(node), prefs: openPreferences, again: () => R.check(node) })));
    if (show.draft) parts.push(el('div', { 'data-kind': 'draft' }, UI.replyPanel.draft(Object.assign({ canDraft: R.flags().draft, canImprove: R.flags().improve }, at.draft) as unknown as PrrDraftState, draftHandlers(node))));
    const fresh = parts.find((part) => part.dataset.kind === 'draft');
    if (fresh) UI.replyPanel.keep(at.body!, fresh, at.draft, (was, now) => was.prrBuilt !== now.value);
    at.body!.replaceChildren(...parts);
    if (fresh) {
      const field = fresh.querySelector('textarea');
      const button = fresh.querySelector<HTMLButtonElement>('[data-at="send"]');
      if (field && button) UI.kit.off(button, !!at.draft!.sending || !field.value.trim());
    }
    if (focused) {
      const box = at.body!.querySelector('[data-kind="' + focused[0] + '"]');
      const next = box && (box.querySelector<HTMLElement>('[data-at="' + focused[1] + '"]:not(:disabled)') || box.querySelector<HTMLElement>('textarea, button:not(:disabled):not([data-at="close"])'));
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
    if (owed) { owed = false; PRR.block.redraw(); tellDrafts(); }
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

  // ---- the draft ------------------------------------------------------------------------------------------------------------------

  // `drawn` is the text the box was last built with: typing changes `text` alone, so nothing is rebuilt under the cursor
  const blank = (): PrrReplyDraft => ({ text: '', drawn: '', ai: null, running: false, improving: false, undo: null, ran: false, job: null, problem: null, edited: false, sending: false, sent: null, wrote: null, token: 0, timer: 0, hidden: false, stored: '', saving: Promise.resolve() });
  const setText = (state: PrrReplyDraft, text: string) => { state.text = text; state.drawn = text; };
  const current = (node: string, state: PrrReplyDraft, token: number) => held.has(node) && held.get(node)!.draft === state && state.token === token;

  // two versions of one reply: neither is dropped. With the text both started from, only what each changed is taken,
  // a paragraph at a time, so that an earlier merge is not added again.
  const paragraphs = (text: string) => text.split(/\n{2,}/).filter(Boolean);
  const union = (a: string[], b: string[]) => a.concat(b.filter((p) => !a.includes(p)));
  // what one version did to each paragraph of the base: what it added before it, and what it put in its place
  function changes(base: string[], next: string[]) {
    const same = Array.from({ length: base.length + 1 }, () => new Array<number>(next.length + 1).fill(0));
    for (let i = base.length - 1; i >= 0; i--) for (let j = next.length - 1; j >= 0; j--) same[i][j] = base[i] === next[j] ? same[i + 1][j + 1] + 1 : Math.max(same[i + 1][j], same[i][j + 1]);
    const added: string[][] = [], put: (string[] | null)[] = base.map(() => null);
    for (let i = 0, j = 0; i < base.length || j < next.length;) {
      if (i < base.length && base[i] === next[j]) { i++; j++; continue; }
      const from = i, start = j;
      while ((i < base.length || j < next.length) && !(i < base.length && base[i] === next[j])) {
        if (j >= next.length || (i < base.length && same[i + 1][j] >= same[i][j + 1])) i++; else j++;
      }
      const words = next.slice(start, j);
      if (i === from) added[from] = words;
      else for (let k = from; k < i; k++) put[k] = k === i - 1 ? words.slice(k - from) : words.slice(k - from, k - from + 1);
    }
    return { added, put };
  }
  function both(mine: string, theirs: string, was: string) {
    if (!mine && !was) return theirs;
    const base = paragraphs(was);
    if (!base.length) return ('\n\n' + mine + '\n\n').includes('\n\n' + theirs + '\n\n') ? mine : mine + '\n\n' + theirs;
    const a = changes(base, paragraphs(mine)), b = changes(base, paragraphs(theirs));
    const out: string[] = [];
    for (let i = 0; i <= base.length; i++) {
      out.push(...union(a.added[i] || [], b.added[i] || []));
      if (i === base.length) break;
      const x = a.put[i], y = b.put[i];
      out.push(...(x && y ? union(x, y) : x || y || [base[i]]));
    }
    return out.join('\n\n');
  }

  // One write at a time for each draft, so that a write is never refused because of the one before it.
  // `at` is read when this is called: the page may be left before the write runs.
  function keep(node: string, state: PrrReplyDraft, at: object = place({ node_id: node })) {
    clearTimeout(state.timer);
    state.timer = 0;
    return (state.saving = state.saving.then(() => write(node, state, at)).catch(() => {}));
  }

  async function write(node: string, state: PrrReplyDraft, at: object) {
    const text = state.text;
    const reply = await PRR.block.ask(op().REPLY_DRAFT_SAVE, Object.assign({ text, was: state.stored }, at));
    const shown = () => held.has(node) && held.get(node)!.draft === state;
    if (reply.ok && typeof reply.conflict === 'string') {
      // another tab wrote first: its words join yours, and the two are saved together
      const theirs: string = reply.conflict;
      const was = state.stored;
      state.stored = theirs;
      if (state.sent) return;
      if (theirs) {
        setText(state, both(state.text, theirs, was));
        Object.assign(state, { undo: null, edited: true, problem: { tone: 'warning', text: 'This draft changed in another tab. Both versions are here. Check them before you send.' } });
        if (shown()) draw(node);
      }
      await write(node, state, at);
      return;
    }
    if (reply.ok) state.stored = text;
    // what is kept is not known: read with the next look at the comments
    else loadedFor = '';
    if (!shown() || state.sent) return;
    if (reply.ok) {
      if (!state.problem || !state.problem.unsaved) return;
      state.problem = null;
    } else {
      state.problem = { tone: 'error', unsaved: true, text: 'Your draft was not saved. Copy it before you reload. ' + UI.errors.words(reply) };
    }
    draw(node);
  }

  function draftHandlers(node: string): PrrDraftOn {
    const state = held.get(node)!.draft!;
    return {
      text: (value: string) => {
        state.text = value;
        state.edited = true;
        if (state.undo !== null) { state.undo = null; draw(node); }
        clearTimeout(state.timer);
        state.timer = setTimeout(() => keep(node, state), SAVE_AFTER_MS);
      },
      again: () => generate(node),
      remove: () => remove(node),
      improve: () => improve(node),
      undo: () => undo(node),
      prefs: openPreferences,
      cancel: () => cancelDraft(node),
      dismiss: () => dismiss(node),
      send: (event: MouseEvent, button: HTMLButtonElement) => send(event, button, node, state)
    };
  }

  function dropJob(job: string | null) {
    const shared = Array.from(held.values()).some((at) => at.draft && at.draft.running && at.draft.job === job);
    if (job && !shared) client().cancel(job);
  }
  function cancelDraft(node: string) {
    const state = held.get(node)!.draft!;
    state.token++;
    state.running = false;
    state.improving = false;
    dropJob(state.job);
    draw(node);
    focusOn(node, 'text');
  }
  // X hides the box and keeps the words; only Delete draft removes them
  function dismiss(node: string) {
    const state = held.get(node)!.draft!;
    state.token++;
    if (state.running) { state.running = false; state.improving = false; dropJob(state.job); }
    if (state.sent || (!state.text && !state.ai)) {
      clearTimeout(state.timer);
      held.get(node)!.draft = null;
    } else {
      state.hidden = true;
      if (state.timer) keep(node, state);
    }
    draw(node);
    back(node, 'draft');
  }
  function remove(node: string) {
    const state = held.get(node)!.draft!;
    state.token++;
    if (state.running) { state.running = false; dropJob(state.job); }
    setText(state, '');
    keep(node, state);
    held.get(node)!.draft = null;
    say(node, 'Draft deleted');
    draw(node);
    back(node, 'draft');
  }
  // whether the keyboard is in this comment's box, so that an answer arriving does not take it from elsewhere
  const inside = (node: string) => {
    const at = held.get(node);
    return !!(at && at.node && at.node.contains((at.node!.getRootNode() as ShadowRoot).activeElement));
  };

  // rewrites what is in the box; Undo puts your words back
  async function improve(node: string) {
    const state = held.get(node)!.draft!;
    const before = state.text;
    if (state.running || state.sending || !before.trim()) return;
    const token = ++state.token;
    const stale = () => !current(node, state, token);
    Object.assign(state, { action: 'improve', running: true, improving: true, job: null, jobState: null, problem: null, undo: null, drawn: before });
    draw(node);
    focusOn(node, 'cancel');
    say(node, 'The agent is writing a suggestion');
    // the thread and the code go with your words, so that the AI knows what they are about
    const row = rowOf(node);
    const facted = row ? await PRR.block.ask(op().REPLY_FACTS, place({ comment_ids: [row.id] })) : { ok: false };
    if (stale()) return;
    const facts = facted.ok ? (facted as unknown as PrrReplyFactsReply).facts[String(row!.id)] : null;
    if (!facts || facts.missing) {
      state.improving = false;
      fail(node, state, { tone: 'error', text: (facts && facts.missing) || (row ? facted.message || UI.errors.words(facted) : 'That comment could not be read.') });
      return;
    }
    const comment = commentFrom(node, facts, facted.viewer);
    comment.thread.push({ author: facted.viewer || 'me', mine: true, body: before });
    const sent = await client().start('improve', [comment], facted.head!);
    let got: PrrReplyOutcome | null = sent.ok ? null : { problem: failure(sent) };
    if (sent.ok) {
      if (stale()) { client().cancel(sent.job!); return; }
      state.job = sent.job!;
      state.jobState = sent.state;
      got = await client().wait(sent.job, { stopped: stale, onState: (now: string) => { state.jobState = now; } });
    }
    if (!got || stale()) return;
    Object.assign(state, { running: false, improving: false });
    if (got.problem) { fail(node, state, got.problem); return; }
    const answer = only(got.results!, node);
    if (answer.error || !answer.text) { fail(node, state, { tone: 'error', text: answer.error || 'The agent gave no suggestion. Your text is unchanged.' }); return; }
    state.undo = before;
    setText(state, answer.text);
    keep(node, state);
    say(node, 'Suggestion ready');
    const mine = inside(node);
    draw(node);
    if (mine) focusOn(node, 'text');
  }
  function undo(node: string) {
    const state = held.get(node)!.draft!;
    setText(state, state.undo!);
    state.undo = null;
    keep(node, state);
    draw(node);
    focusOn(node, 'text');
  }

  async function send(event: MouseEvent, button: HTMLButtonElement, node: string, state: PrrReplyDraft) {
    if (!event.isTrusted || state.sending || state.sent) return;
    const row = rowOf(node);
    // what is sent is what the box shows
    state.text = button.closest('[data-kind="draft"]')!.querySelector('textarea')!.value;
    const text = state.text.trim();
    if (!row || !text) return;
    UI.kit.off(button, true);
    state.sending = true;
    state.problem = null;
    state.token++;
    if (state.running) { state.running = false; state.improving = false; dropJob(state.job); }
    state.undo = null;
    state.drawn = state.text;
    draw(node);
    const fields = place({ comment_id: row.id, text });
    // another pull request may be open by the time GitHub answers
    const kept = place({ node_id: node });
    const reply = await PRR.block.ask(op().REPLY_SEND, fields);
    state.sending = false;
    const mine = inside(node);
    if (reply.ok && reply.sent) {
      clearTimeout(state.timer);
      state.sent = { message: reply.message, url: /^https:\/\/github\.com\//.test(reply.url!) ? reply.url! : '' };
      setText(state, '');
      keep(node, state, kept);   // removes the kept copy, unless another tab has changed it since
      say(node, reply.message || 'Reply sent.');
      draw(node);
      if (mine) focusOn(node, 'close');
      await PRR.block.refresh();
      return;
    }
    state.problem = { tone: reply.reason === 'pending-review' ? 'warning' : 'error', text: reply.message || UI.errors.words(reply) };
    draw(node);
    if (mine) focusOn(node, 'send');
  }

  const openPreferences = () => self.PRR_SWITCH.send({ v: PRR.contract.version, type: PRR.contract.message.OPEN_OPTIONS, section: 'h-ai' });

  function failure(reply: PrrReplyJob): PrrReplyProblem {
    if (reply.state === 'timeout') return { tone: 'error', text: 'The agent took too long. Try again.' };
    const detail = String(reply.detail || '');
    return { tone: 'error', text: detail || UI.errors.words(reply), prefs: UI.errors.inPreferences(reply.state) };
  }

  function begin(node: string) {
    const at = entry(node);
    const state = at.draft && !at.draft.sent ? at.draft : (at.draft = blank());
    Object.assign(state, { action: 'draft', running: true, improving: false, ran: true, job: null, jobState: null, problem: null, hidden: false, token: state.token + 1 });
    draw(node);
    drawnThen(() => say(node, 'The agent is drafting a reply'));
    return state;
  }
  function fail(node: string, state: PrrReplyDraft, problem: PrrReplyProblem) {
    state.running = false;
    state.problem = Object.assign({ retry: state.action }, problem);
    draw(node);
  }
  const linkTo = (p: NonNullable<PrrReplyAnswer['proof']>[number]) => 'https://github.com/' + ctx!.owner + '/' + ctx!.repo + '/blob/' + p.sha + '/' +
    p.path.split('/').map(encodeURIComponent).join('/') + (p.line ? '#L' + p.line + (p.end_line! > p.line ? '-L' + p.end_line : '') : '');
  function land(node: string, state: PrrReplyDraft, answer: PrrReplyAnswer) {
    state.running = false;
    if (answer.error) { fail(node, state, { tone: 'error', text: answer.error }); return; }
    const reply = answer.text || '', why = reply ? '' : answer.note || 'The agent gave no reply. Write the reply yourself.';
    const proof = (answer.proof || []).map((p) => ({ sha: p.sha, path: p.path, start: p.line, url: linkTo(p) }));
    state.ai = { view: answer.view || '', proof, why, note: answer.note || '' };
    if (reply) {
      // an Undo still offered means the box was not typed in since, so it still leads to the person's words
      if (state.undo === null && state.text.trim() && state.text !== reply) state.undo = state.text;
      // the box is brought up to what was typed first, or an answer like the last one would not replace it
      state.drawn = state.text;
      draw(node);
      setText(state, reply);
      state.wrote = reply;
      keep(node, state);
    }
    draw(node);
    drawnThen(() => say(node, reply ? 'Draft reply ready' : why));
  }

  const stale = (x: PrrReplyItem) => !current(x.row.node_id, x.state, x.token);
  const following = new Map<string, PrrReplyReady[]>();     // job id -> the drafts that wait for it
  // pull request -> its jobs that were running when you left it. Their answers are put in the boxes when you come back.
  const left = new Map<string, Map<string, PrrReplyReady[]>>();
  const pageKey = () => ctx!.owner + '/' + ctx!.repo + '#' + ctx!.pr;

  async function follow(job: string, ready: PrrReplyReady[]) {
    following.set(job, ready);
    const answer = await client().wait(job, { stopped: () => ready.every(stale), onState: (now: string) => ready.forEach((x) => { if (!stale(x)) x.state.jobState = now; }) });
    if (following.get(job) === ready) following.delete(job);
    if (answer) hand(ready, answer);
  }
  function hand(ready: PrrReplyReady[], answer: PrrReplyOutcome) {
    atOnce(() => ready.filter((x) => !stale(x)).forEach((x) => {
      if (answer.problem) fail(x.row.node_id, x.state, answer.problem);
      else land(x.row.node_id, x.state, only(answer.results!, x.row.node_id));
    }));
  }
  function pickUp() {
    const jobs = helper() && left.get(pageKey());
    if (!jobs) return;
    left.delete(pageKey());
    const rows = draftable();
    jobs.forEach((list, job) => {
      const ready: PrrReplyReady[] = [];
      atOnce(() => list.forEach(({ row: was, state, facts }) => {
        const row = rows.find((r) => r.node_id === was.node_id);
        // a draft begun since you came back is not replaced
        if (!row || held.get(row.node_id)?.draft) return;
        entry(row.node_id).draft = state;
        ready.push({ row, state, facts, token: ++state.token });
        draw(row.node_id);
      }));
      if (ready.length) follow(job, ready);
    });
  }

  // one job of at most ten comments
  async function run(list: PrrReplyItem[]) {
    const got = await PRR.block.ask(op().REPLY_FACTS, place({ comment_ids: list.map((x) => x.row.id) }));
    const ready: PrrReplyReady[] = [];
    atOnce(() => list.filter((x) => !stale(x)).forEach((x) => {
      if (!got.ok) { fail(x.row.node_id, x.state, { tone: 'error', text: got!.message || UI.errors.words(got!) }); return; }
      const f = (got as unknown as PrrReplyFactsReply).facts[String(x.row.id)];
      if (!f || f.missing) { fail(x.row.node_id, x.state, { tone: 'error', text: (f && f.missing) || 'That comment could not be read.' }); return; }
      ready.push(Object.assign(x, { facts: f }));
    }));
    if (!ready.length) return;
    // words in the box that the AI did not write are your notes for it
    const only1 = list.length === 1 ? ready[0].state : null;
    const notes = only1 && only1.text.trim() && only1.text !== only1.wrote ? only1.text.trim() : '';
    if (notes) ready[0].facts.notes = notes;
    const sent = await client().start('reply', ready.map((x) => commentFrom(x.row.node_id, x.facts, got.viewer)), got.head!);
    if (!sent.ok) { hand(ready, { problem: failure(sent) }); return; }
    if (ready.every(stale)) { client().cancel(sent.job!); return; }
    ready.forEach((x) => { if (!stale(x)) Object.assign(x.state, { job: sent.job, jobState: sent.state }); });
    await follow(sent.job!, ready);
  }

  // opens the box, so that notes can be written first
  R.draft = function (node: string) {
    const at = entry(node);
    const state = at.draft && !at.draft.sent ? at.draft : (at.draft = blank());
    Object.assign(state, { hidden: false });
    draw(node);
    focusOn(node, 'text');
  };

  async function generate(node: string) {
    const at = held.get(node);
    if (at && at.draft && at.draft.running) return;
    const state = begin(node), token = state.token;
    focusOn(node, 'cancel');
    await PRR.block.refresh();
    if (!current(node, state, token)) return;
    const row = draftable().find((r) => r.node_id === node);
    if (!row) { fail(node, state, { tone: 'warning', text: helper() ? 'This thread can no longer be replied to.' : 'GitHub could not be reached.' }); return; }
    await run([{ row, state, token }]);
  }

  const undrafted = () => (isOpen() ? PRR.block.toDraft(data()!) : []).filter((r) => { if (!r.thread) return false; const at = held.get(r.node_id); return !(at && at.draft && (at.draft.running || at.draft.text || at.draft.sent)); });
  R.draftAll = async function (only?: string[]) {
    const here = ctx, halts = PRR.agent.halts();
    await PRR.block.refresh();
    if (!here || !PRR.block.on(here) || PRR.agent.halts() !== halts) return;
    const list = undrafted().map((row) => row.node_id).filter((node) => !only || only.includes(node));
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
    held.get(node)!.check = null;
    draw(node);
    back(node, a ? 'check-show' : 'check');
  }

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

  // `bulk`, from "check all": {facts(), queue(task)}. Answers 'answered', 'failed' or nothing.
  R.check = async function (node: string, bulk?: PrrReplyBulk) {
    const at = entry(node);
    if (at.check && at.check.running) return;
    remember(node, null);
    const state: PrrReplyCheck = (at.check = { running: true, started: Date.now(), job: null, jobState: null, problem: null, token: 0 });
    const stale = () => !held.has(node) || held.get(node)!.check !== state || state.token !== 0;
    let ended: PrrReplyEnded;
    const inCheck = () => { const box = at.body!.querySelector('[data-kind="check"]'); return !!box && box.contains((at.node!.getRootNode() as ShadowRoot).activeElement); };
    const stop = (more: { problem?: PrrReplyProblem }) => { const held = !!at.node && inCheck(); Object.assign(state, { running: false }, more); ended = more.problem ? 'failed' : 'answered'; draw(node, !!bulk); drawnThen(() => { if (!more.problem) say(node, 'AI check ready'); if (held && !inCheck()) back(node, 'check'); }); };
    draw(node, !!bulk);
    drawnThen(() => say(node, 'The agent is checking what changed'));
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
    const saved = await PRR.block.save(ctx!, { node_id: node }, { ai: { answer: answer.answer!, why: (answer.text || '').slice(0, 300), sha: got!.head,
      title: (facts.commits || []).find((c) => c.sha === got!.head)?.message.split('\n')[0]!.slice(0, 200) } });
    if (saved) checked.set(node, last as number);
    stop(saved ? {} : { problem: { tone: 'error', text: 'The agent answered, but it could not be saved. Try again.' } });
    return ended;
  };

  // nothing to pay for: marked Addressed with no reply since, or already answered for these commits and these replies
  function settled(row: PrrReplyRow) {
    const saved = data()!.data[row.node_id] || {};
    if (doneWith(row)) return true;
    if (!saved.ai || !since || saved.ai.sha !== since.head) return false;
    return !factsOfRow(row)!.newer_reply || checked.get(row.node_id) === lastPosted(row).id;
  }
  const toCheck = () => submitted().filter((row) => isNewer(row) && !settled(row));

  // every posted comment of yours, resolved ones too: Resolved does not show that the point was met
  const posted = () => {
    const first = new Map<string, PrrReplyRow>();
    if (isOpen()) data()!.comments.forEach((r) => { if (r.thread && !first.has(r.thread)) first.set(r.thread, r); });
    return Array.from(first.values()).filter((r) => r.mine && !r.pending);
  };
  R.posted = () => posted().map((r) => r.node_id);
  // what a bulk run waits for, and its Stop
  R.failed = (node: string) => !!held.get(node)?.check?.problem;
  R.busy = (node: string) => { const at = held.get(node); return !!(at && ((at.draft && at.draft.running) || (at.check && at.check.running))); };
  R.stop = (node: string) => {
    const at = held.get(node);
    if (at && at.check && at.check.running) cancelCheck(node);
    if (at && at.draft && at.draft.running) cancelDraft(node);
  };
  R.openPointKeys = () => {
    const out: string[] = [];
    document.querySelectorAll('.js-comment-body').forEach((body) => {
      if (BOT.test(authorOf(body))) pointsIn(body).forEach((point) => { const key = pointKey(body, point); if (!pointStatus(key)) out.push(key); });
    });
    return out;
  };
  R.drawPoints = () => { if (ctx && data()) drawPoints(); };
  R.openPoints = () => {
    const out: PrrPromptComment[] = [];
    document.querySelectorAll('.js-comment-body').forEach((body) => {
      const author = authorOf(body);
      if (!BOT.test(author)) return;
      pointsIn(body).forEach((point) => {
        if (!pointStatus(pointKey(body, point))) out.push({ path: point.path, line: point.line, author, mine: false, body: [point.title, point.more].filter(Boolean).join('\n\n'), replies: [] });
      });
    });
    return out;
  };
  R.checkAll = async function (all?: boolean) {
    const rows = (all ? posted() : toCheck()).filter((row) => { const at = held.get(row.node_id); return !(at && at.check && at.check.running); });
    if (elsewhere) elsewhere.remove();
    const groups = new Map<string, () => Promise<PrrReplyFactsReply>>();
    for (let at = 0; at < rows.length; at += BATCH) {
      const list = rows.slice(at, at + BATCH);
      let read: Promise<PrrReplyFactsReply> | null = null;
      const facts = (): Promise<PrrReplyFactsReply> => (read = read || PRR.block.ask(op().REPLY_FACTS, place({ comment_ids: list.map((r) => r.id) })) as unknown as Promise<PrrReplyFactsReply>);
      list.forEach((r) => groups.set(r.node_id, facts));
    }
    const here = ctx;
    const ended = await Promise.all(atOnce(() => rows.map((row) => R.check(row.node_id, { facts: groups.get(row.node_id) }))));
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

  // that replies to your own pull request are being drafted, in the page's message area
  let told = '', toldBox: Node | null = null;
  function draftWords() {
    const now = data();
    if (!now || !self.PRR_TRACKING.isOwn(now)) return '';
    const running = waiting().map((r) => held.get(r.node_id)?.draft).filter((d) => d && !d.hidden && d.running && d.bulk).length;
    return running ? 'Drafting ' + UI.kit.plural(running, 'reply', 'replies') : '';
  }
  // said only when it changes: a redraw neither brings back a dismissed message nor covers a newer one
  function tellDrafts() {
    const words = ctx && !PRR.isOff() ? draftWords() : '';
    const key = words && ctx!.owner + '/' + ctx!.repo + '#' + ctx!.pr + ' ' + words;
    const area = PRR.pageActions;
    if (key === told || !area || !area.say) return;
    told = key;
    if (words) toldBox = area.say('muted', words, null, true);
    else if (toldBox) area.unsay(toldBox);
  }

  // ---- what Actions and the button beside it offer -----------------------------------------------------------------------------------

  R.offers = function () {
    const flags = R.flags();
    const rows = waiting();
    const oldest = rows.slice().sort((a, b) => (a.id as number) - (b.id as number))[0];
    const f = oldest && factsOfRow(oldest);
    const reviewed = !!since && !!since.review;
    const moved = reviewed && (since!.new_commits > 0 || since!.force_pushed === true);
    return {
      drafts: flags.draft ? undrafted().length : 0,
      checks: flags.check ? toCheck().length : 0,
      moved,
      pushedSinceComments: !!f && f.newer_commits > 0,
      newCommits: isOpen() && moved && since!.since_command ? { count: since!.new_commits, forced: since!.force_pushed === true } : null
    };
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
        const focused = drawn.shadowRoot!.activeElement?.getAttribute('aria-label');
        made.host.shadowRoot!.querySelector('details')!.open = !!drawn.shadowRoot!.querySelector('details')!.open;
        drawn.replaceWith(made.host);
        if (focused) Array.from(made.host.shadowRoot!.querySelectorAll('button')).find((b) => b.getAttribute('aria-label') === focused)?.focus({ preventScroll: true });
      } else at.after(made.host);
    });
  }

  async function move(from: string, to: string, text: string) {
    // both read now: another pull request may be open by the second write
    const put = place({ node_id: to, text, was: '' }), clear = place({ node_id: from, text: '', was: text });
    const saved = await PRR.block.ask(op().REPLY_DRAFT_SAVE, put);
    if (saved.ok && saved.conflict === undefined) await PRR.block.ask(op().REPLY_DRAFT_SAVE, clear);
  }

  // ---- reading ----------------------------------------------------------------------------------------------------------------------

  // What the answers are about: they are asked for again when this changes, and now and then for commits pushed since. The same
  // comments read again change nothing. An answer that failed is asked for again sooner.
  const LOAD_MS = 300000, LOAD_FAILED_MS = 60000;
  let loadedFor = '', loadAt = 0, loads = 0, read: { data: PrrReplyData | null; about: string } = { data: null, about: '' };
  // another tab or a session may have saved a draft while you were away
  document.addEventListener('visibilitychange', () => { if (!document.hidden) loadAt = Math.min(loadAt, Date.now()); });
  function aboutNow(now: PrrReplyData) {
    if (read.data !== now) read = { data: now, about: JSON.stringify([now.state, now.ai, now.comments]) };
    return PRR.anchors.head() + read.about;
  }
  async function load(now: PrrReplyData) {
    const mine = ++loads;
    const ids = submitted().concat(draftable()).map((r) => r.id);
    const [drafts, found] = await Promise.all([
      PRR.block.ask(op().REPLY_DRAFTS, place()),
      PRR.block.ask(op().CHANGES_CHECK, place({ comment_ids: ids }))
    ]);
    // asked again since, or another pull request is open by now
    if (mine !== loads) return;
    loadAt = Date.now() + (found.ok && drafts.ok ? LOAD_MS : LOAD_FAILED_MS);
    since = found.ok ? found as unknown as PrrReplySince : null;
    if (drafts.ok) {
      Object.keys(drafts.drafts!).forEach((from: string) => {
        let node = from, row = rowOf(node);
        // saved under another comment of the thread, as a coding session does: it belongs to the one that waits
        const to = row && draftable().find((r) => r.thread === row!.thread);
        if (to && to.node_id !== from && !drafts.drafts![to.node_id]) {
          node = to.node_id;
          row = to;
          move(from, node, String(drafts.drafts![from].text));
        }
        if (!row || !draftable().some((r) => r.node_id === node)) return;
        const at = entry(node);
        const state = at.draft || (at.draft = blank());
        if (state.running || state.sending || state.sent || state.edited) return;
        if (state.text === drafts.drafts![from].text) { state.stored = state.text; return; }
        // the AI's words stay in the box; the kept draft is still noted, so that saving over it is not read as another tab
        if (state.text && state.ran) { state.stored ||= String(drafts.drafts![from].text); return; }
        state.stored = String(drafts.drafts![from].text);
        setText(state, String(drafts.drafts![from].text));
      });
    }
    PRR.block.redraw();
    tellDrafts();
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
    tellDrafts();
    if (before !== JSON.stringify([available, PRR.agentName])) { loadedFor = ''; PRR.block.redraw(); }
    if (!helper()) return;
    pickUp();
    const about = aboutNow(data()!);
    if (loadedFor === about && (Date.now() < loadAt || document.hidden)) return;
    loadedFor = about;
    loadAt = Date.now() + LOAD_MS;
    await load(data()!);
  };
  R.synced = (nodes: string[]) => {
    nodes.forEach((node) => {
      const at = held.get(node), state = at && at.draft;
      if (state && !state.running && !state.sending && !state.sent && !state.timer && state.text === state.stored) at!.draft = null;
    });
    loadedFor = '';
  };
  R.remove = () => (told = '', toldBox && PRR.pageActions && PRR.pageActions.unsay(toldBox), document.querySelectorAll('[data-prr-points], [data-prr-elsewhere]').forEach((n) => n.remove()));
  R.reset = function () {
    R.remove();
    const off = PRR.flag && PRR.flag.on === false;
    const drop = new Set<string | null>();
    const running = new Map<string, PrrReplyReady[]>();
    following.forEach((list, job) => {
      const kept = list.filter((x) => !stale(x) && x.state.jobState !== 'waiting');
      if (kept.length) running.set(job, kept);
    });
    if (ctx && !off && running.size) left.set(pageKey(), running);
    held.forEach((at, node) => {
      if (at.draft) {
        if (at.draft.timer && !at.draft.sent) keep(node, at.draft);
        at.draft.token++;
        clearTimeout(at.draft.timer);
        // nobody would see a draft that still waits its turn, and it would be paid for
        if (at.draft.running && at.draft.job && at.draft.jobState === 'waiting') drop.add(at.draft.job);
      }
      // nor a waiting check
      const check = at.check;
      if (check && check.running) { check.token++; if (check.jobState === 'waiting') drop.add(check.job); }
    });
    drop.forEach((job) => client().cancel(job));
    held.clear();
    checked.clear();
    since = null; loadedFor = ''; loads++; read = { data: null, about: '' }; ctx = null; askedAt = 0;
  };
})(self.PRR);
