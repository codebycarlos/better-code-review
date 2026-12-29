// Improve with AI and Ask AI on a comment: what each comment's boxes hold, and the jobs behind them. The service worker holds the
// jobs, so a suggestion is found again after a reload. Nothing here writes to GitHub: a suggestion is put in GitHub's own edit box.
type PrrAiKind = 'improve' | 'ask';
type PrrAiFlags = Record<PrrAiKind, boolean>;
type PrrAiTarget = string | { container?: Element; node_id?: string };
interface PrrImprove {
  reply?: boolean;
  instruction: string; running: boolean; job: { id: string; state?: string; wanted: Set<string> } | null;
  text: string | null; original: string | null; based: string | null | undefined; fresh: string | null; freshBased?: string | null | undefined;
  asked?: string | null | undefined; undo: Partial<PrrImprove> | null; problem: PrrAiProblem | null;
  updated: { said: string; message: string } | null; sending: boolean; token: number; hidden: boolean; progress?: string | undefined;
}
interface PrrAsk {
  question: string; asked: string; answers: { question: string; answer: string; job?: string | null }[];
  running: boolean; job: { id: string; state?: string } | null; problem: PrrAiProblem | null; token: number;
}
interface PrrAiHeld { stage?: string; improve: PrrImprove | null; ask: PrrAsk | null; node: HTMLElement | null; said: { node: HTMLElement; say(words: string): void } | null; body?: HTMLElement; row?: HTMLElement; fresh?: boolean }
interface PrrAiTaken { node: string; state: PrrImprove; stale: () => boolean; based?: string }
interface PrrAiOut { key: string; thread: { author: string; mine: boolean; body: string }[]; id?: number; path?: string; line?: number; side?: string; diff_hunk?: string; convention?: string }
interface PrrAiResult { ok: boolean; state?: string; detail?: string; output?: { results: { key: string; text?: string; error?: string }[] } }
interface PrrAiJobReply extends PrrAiResult { job?: string; result?: PrrAiResult; ai?: { state: string; jobs: string[] } }
interface Prr {
  ai: {
    flags(): PrrAiFlags;
    notReady(): '' | 'off' | 'unconnected';
    box(node: string): HTMLElement | null;
    provider: { send(type: string, fields?: object): Promise<PrrAiJobReply>; pull(): { url: string; head_sha?: string } };
    marked(): number;
    improveAll(): Promise<void>;
    openImprove(node: string): void;
    stage(node: string): string;
    actions(node: string): HTMLElement | null;
    improving(node: string): boolean;
    rewrite(node: string): void;
    open(p: PrrAiTarget | null | undefined, kind: string): void;
    openAsk(node: string): void;
    refresh(context: PrrPageCtx): Promise<void>;
    reset(): void;
  };
}
(function (PRR) {
  'use strict';
  if (PRR.ai) return;
  const UI = self.PRRUI, ANSWERS = self.PRR_ANSWERS;
  const { el, announcer } = UI.kit;
  const P = (PRR.ai = {} as Prr['ai']);
  const ASK_AGAIN_MS = 60000;
  const WORDS = {
    timeout: 'The AI took too long. Your comment has not changed.',
    unusable: 'The AI\u2019s answer could not be used.',
    askTimeout: 'The AI took too long. Ask again.',
    lost: 'The answer was lost when the extension restarted. Your comment has not changed.',
    askLost: 'The answer was lost when the extension restarted. Ask again.',
    submitted: 'This comment is no longer pending. Nothing was changed.',
    gone: 'This comment is no longer on the page. Your text is kept.',
    changed: 'Your comment changed since this suggestion, so nothing was changed.',
    unknown: 'Your comment may have changed since this suggestion, so check it first. Press Edit comment with this again to replace it.'
  };

  let on: PrrAiFlags = { improve: false, ask: false }, available: PrrAiFlags = { improve: false, ask: false }, askedAt = 0, ctx: PrrPageCtx | null = null;
  const held = new Map<string, PrrAiHeld>();      // node id -> { improve, ask, node, said }
  const asks = new Map<string, Pick<PrrAsk, 'question' | 'answers'>>();      // node id -> what a closed Ask AI box held, for as long as the page is open

  const data = () => PRR.block.state().data;
  const rowOf = (node: string) => (data() ? data()!.comments.find((r) => r.node_id === node) : null);
  const savedOf = (node: string): PrrKeptShown => (data() && data()!.data[node]) || {};

  function entry(node: string): PrrAiHeld {
    if (!held.has(node)) held.set(node, { improve: null, ask: null, node: null, said: null });
    return held.get(node)!;
  }
  const live = (node: string, kind: PrrAiKind, state: object) => held.has(node) && held.get(node)![kind] === state;

  // Why Improve with AI cannot be used: switched off here, or the helper said no AI is ready. '' while unknown.
  let unconnected = false, switchedOff = false;
  P.notReady = () => (switchedOff ? 'off' : unconnected ? 'unconnected' : '');
  P.flags = () => ({ improve: !PRR.isOff() && available.improve && on.improve, ask: !PRR.isOff() && available.ask && on.ask });
  // the part that goes under the comment, the same element from one drawing of the block to the next
  P.box = function (node: string) {
    const at = held.get(node), flags = P.flags();
    return at && ((at.improve && !at.improve.hidden && flags.improve) || (at.ask && flags.ask)) ? at.node : null;
  };

  // The box's buttons, for the footer under it to hold, so there is one row. They follow each later drawing of the box.
  P.actions = function (node: string) {
    const at = held.get(node);
    if (!at || !P.box(node)) return null;
    at.row = at.row || el('div', { class: 'prr-ai-actions', 'data-kind': 'improve' });
    take(at);
    return at.row;
  };
  function take(at: NonNullable<ReturnType<typeof held.get>>) {
    const from = at.body!.querySelector('[data-kind="improve"] [data-slot="actions"]');
    if (!from) return;
    at.row!.replaceChildren(...from.childNodes);
    from.remove();
  }
  P.improving = function (node: string) {
    const at = held.get(node);
    return !!(at && at.improve && !at.improve.hidden && P.flags().improve);
  };

  // what the footer beside the field shows of the request: '', 'running', 'suggested' or both
  P.stage = function (node: string) {
    const state = held.get(node)?.improve;
    if (!state || state.hidden) return '';
    return (state.running ? 'running' : '') + (state.text != null && !state.updated ? 'suggested' : '');
  };
  P.rewrite = function (node: string) {
    P.openImprove(node);
    start([node]);
  };

  // ---- drawing ------------------------------------------------------------------------------------------------------------------

  function draw(node: string) {
    const at = held.get(node);
    if (!at) return;
    if (!at.node) {
      const said = announcer();
      at.said = said;
      at.body = el('div', {});
      at.node = el('div', { class: 'prr-ai-box' }, at.body, said.node);
      at.fresh = true;
    }
    const where = at.node.getRootNode() as Document | ShadowRoot;
    const active = where.activeElement as HTMLElement | null;
    const focused = active && (at.node.contains(active) || at.row?.contains(active)) ? [active.closest<HTMLElement>('[data-kind]')!.dataset.kind, active.dataset.at] : null;
    const flags = P.flags(), stage = P.stage(node), row = rowOf(node);
    const moved = at.stage !== stage;
    at.stage = stage;
    if (at.improve) at.improve.reply = !!row && PRR.block.state().data!.comments.find((r) => r.thread && r.thread === row.thread) !== row && !!row.thread;
    const parts: HTMLElement[] = [];
    if (at.improve && !at.improve.hidden && flags.improve) parts.push(wrap('improve', UI.aiPanel.improve(at.improve, improveHandlers(node))));
    if (at.ask && flags.ask) parts.push(wrap('ask', UI.aiPanel.ask(at.ask, askHandlers(node))));
    parts.forEach((part) => {
      const kind = part.dataset.kind as PrrAiKind;
      const old = at.body!.querySelector<HTMLElement>('[data-kind="' + kind + '"]');
      UI.aiPanel.keep(old || el('div', {}), part, at[kind]!, (was, now) => (was as HTMLInputElement).value !== (now as HTMLInputElement).value);
    });
    at.body!.replaceChildren(...parts);
    if (at.row) { at.row.replaceChildren(); if (at.row.isConnected) take(at); }
    if (moved || at.fresh || !parts.length || !at.node.isConnected) { at.fresh = !parts.length; PRR.block.redraw(); }
    if (focused) {
      const box = at.body!.querySelector('[data-kind="' + focused[0] + '"]');
      const next = box && (at.row?.querySelector<HTMLElement>('[data-at="' + focused[1] + '"]') || box.querySelector<HTMLElement>('[data-at="' + focused[1] + '"]') || box.querySelector<HTMLElement>('input, textarea, button:not([data-at="close"])'));
      if (next) next.focus({ preventScroll: true });
    }
  }
  const wrap = (kind: PrrAiKind, node: Node) => el('div', { 'data-kind': kind }, node);
  function focusOn(node: string, kind: PrrAiKind, name: string) {
    const at = held.get(node);
    const target = at && at.body && ((kind === 'improve' && at.row?.querySelector<HTMLElement>('[data-at="' + name + '"]')) || at.body.querySelector<HTMLElement>('[data-kind="' + kind + '"] [data-at="' + name + '"]'));
    if (target) target.focus({ preventScroll: true });
  }
  function reveal(node: string, kind: PrrAiKind, name: string) {
    focusOn(node, kind, name);
    const at = held.get(node);
    const box = at && at.body && at.body.querySelector('[data-kind="' + kind + '"]');
    if (box) box.scrollIntoView({ block: 'nearest' });
  }
  const say = (node: string, words: string) => { const at = held.get(node); if (at && at.said) at.said.say(words); };
  async function copy(node: string, text: string) {
    let done = true;
    try { await navigator.clipboard.writeText(text); } catch (e) { done = false; }
    say(node, done ? 'Copied' : UI.notice.WORDS.copy);
    return done;
  }
  const back = (node: string, name: string) => { if (PRR.block.focusBack) PRR.block.focusBack(node, name); };

  // ---- what a job or a reply that failed means -----------------------------------------------------------------------------------

  const failure = (reply: PrrAiJobReply, late?: string): PrrAiProblem => (reply.state === 'timeout' ? { tone: 'error', text: late || WORDS.timeout, button: 'retry' }
    : { tone: 'error', text: reply.detail || UI.errors.words(reply), button: UI.errors.inPreferences(reply.state) ? 'prefs' : 'retry' });
  const openPreferences = () => self.PRR_SWITCH.send({ v: PRR.contract.version, type: PRR.contract.message.OPEN_OPTIONS });

  // ---- the adapter's jobs ------------------------------------------------------------------------------------------------------

  const POLL_MS = 500;
  const send = async (type: string, fields?: object): Promise<PrrAiJobReply> => {
    try {
      return (await self.PRR_SWITCH.send(Object.assign({ v: PRR.contract.version, type: 'ai.' + type }, fields))) || { ok: false, state: 'host-error' };
    } catch (e) { return { ok: false, state: 'host-error' }; }
  };
  const pull = () => {
    const out: { url: string; head_sha?: string } = { url: 'https://github.com/' + ctx!.owner + '/' + ctx!.repo + '/pull/' + ctx!.pr };
    const head = PRR.anchors.head();
    if (/^[0-9a-f]{40}$/.test(head)) out.head_sha = head;
    return out;
  };
  // the job's result once it is done, or null when `stale()` turns true
  async function wait(job: { id: string; state?: string }, stale: () => boolean): Promise<PrrAiResult | null> {
    for (;;) {
      const reply = await send('job', { job: job.id });
      if (stale()) return null;
      if (!reply.ok) return reply;
      if (reply.state === 'done') return reply.result!;
      job.state = reply.state;
      await new Promise((r) => setTimeout(r, POLL_MS));
    }
  }
  P.provider = { send, pull };

  // ---- Improve with AI ----------------------------------------------------------------------------------------------------------

  const blank = (): PrrImprove => ({ instruction: '', running: false, job: null, text: null, original: null, based: null, fresh: null, undo: null, problem: null, updated: null, sending: false, token: 0, hidden: false });

  function improveHandlers(node: string): PrrAiImproveOn {
    const state = held.get(node)!.improve!;
    return {
      instruction: (value: string) => { state.instruction = value; },
      text: (value: string) => { state.text = value; if (state.undo) { state.undo = null; draw(node); } },
      start: () => start([node]),
      retry: () => start([node]),
      improve: () => start([node]),
      cancel: () => cancel(node),
      update: () => update(node),
      close: () => dismiss(node),
      prefs: openPreferences,
      copy: (text?: string) => copy(node, text != null ? text : state.text!),
      useFresh: () => {
        const undo = { text: state.text, original: state.original, based: state.based, fresh: state.fresh, freshBased: state.freshBased };
        Object.assign(state, { text: state.fresh, original: state.fresh, based: state.freshBased, fresh: null, undo });
        draw(node);
        focusOn(node, 'improve', 'suggestion');
      },
      undoFresh: () => { Object.assign(state, state.undo, { undo: null }); draw(node); focusOn(node, 'improve', 'suggestion'); }
    };
  }

  // the page's own comment, which GitHub's box is opened on
  const onPage = (node: string) => {
    const found = PRR.block.onPage().find((p) => { const hit = PRR.block.hit(p.container); return hit && hit.row.node_id === node; });
    return found ? found.comment : null;
  };
  const pendingMine = (now: PrrBlockData | null, node: string) => {
    const row = now && now.comments.find((r) => r.node_id === node);
    return row && row.pending && row.mine ? row : null;
  };
  const thread = (now: PrrBlockData, row: PrrBlockRow, body: string) => (row.thread ? now.comments.filter((r) => r.thread === row.thread) : [row])
    // every other reply is kept, and the comment the job is about goes last, as the interface has it
    .filter((r) => r.node_id !== row.node_id && !(r.pending && !r.mine))
    .map((r) => ({ author: r.author, mine: !!r.mine, body: r.body || '' }))
    .concat({ author: row.author, mine: !!row.mine, body });

  const lines = (text: unknown) => String(text).replace(/\r\n/g, '\n').trim();
  // what a suggestion was written from, short enough to be saved beside its job id
  const mark = (text: string) => Array.from(lines(text)).reduce((h, c) => Math.imul(h ^ c.codePointAt(0)!, 16777619) >>> 0, 2166136261).toString(36);
  // the saved value: the job id, then what it was written from, then whether you closed it
  const SAVED = /^(.*?)(?:=h([0-9a-z]+))?(=x)?$/;
  const savedJob = (value: string) => { const [, id, based, closed] = SAVED.exec(value)!; return { id, based, closed: !!closed } as { id: string; based: string | undefined; closed: boolean }; };
  const savedValue = (id: string, based?: string | null, closed?: boolean) => id + (based ? '=h' + based : '') + (closed ? '=x' : '');
  function remember(node: string, state: PrrImprove, closed?: boolean) {
    if (state.job && savedOf(node).suggestion) PRR.block.save(ctx!, { node_id: node }, { suggestion: savedValue(state.job.id, state.asked, closed) });
  }

  // One press, one job: for one comment, or for every marked one.
  // what you said should change: the field under a comment that needs work
  const wished = (node: string) => {
    const row = rowOf(node);
    return (row && PRR.block.statusOf(data()!, row) === 'improve' && savedOf(node).request) || '';
  };
  // beside the field the instruction line is hidden, so an older instruction does not count
  const noted = (node: string) => { const row = rowOf(node); return !!row && PRR.block.statusOf(data()!, row) === 'improve'; };
  async function start(nodes: string[], progress?: string): Promise<void> {
    // a request is about its own comment, so one with something to change goes alone
    if (nodes.length > 1) {
      const alone = nodes.filter(wished);
      if (alone.length) {
        const rest = nodes.filter((node) => !alone.includes(node));
        await Promise.all(alone.map((node) => start([node], progress)).concat(rest.length ? [start(rest, progress)] : []));
        return;
      }
    }
    const taken: PrrAiTaken[] = [];
    nodes.forEach((node) => {
      const at = entry(node);
      const state = at.improve || (at.improve = blank());
      if (state.running) return;
      const token = ++state.token;
      Object.assign(state, { running: true, job: null, problem: null, updated: null, hidden: false, progress });
      taken.push({ node, state, stale: () => !live(node, 'improve', state) || state.token !== token });
      draw(node);
      say(node, 'AI is writing a suggestion');
    });
    if (!taken.length) return;
    const pr = pull();     // read now: another pull request may be open by the time the comments are read
    const now = await PRR.block.refresh();
    const stop = (one: PrrAiTaken, problem: PrrAiProblem) => { one.state.running = false; one.state.problem = problem; draw(one.node); };
    const ready: { one: PrrAiTaken; out: PrrAiOut }[] = [];
    for (const one of taken) {
      if (one.stale()) continue;
      const row = pendingMine(now, one.node), comment = row && onPage(one.node);
      // the saved text as GitHub holds it: the page's comment is only needed when that could not be read
      const stored = !!row && !now!.partial && typeof row.body === 'string' && !!row.body;
      if (!row || (!stored && !comment)) {
        const why = now && now.comments.some((r) => r.node_id === one.node) && !row ? 'submitted' : 'gone';
        stop(one, { tone: 'warning', text: WORDS[why], button: one.state.text != null ? 'copy' : null });
        continue;
      }
      const source = stored ? { ok: true as const, text: row.body } : await PRR.githubBox.raw(comment!);
      if (one.stale()) continue;
      if (!source.ok) { stop(one, { tone: 'error', text: source.reason, button: 'retry' }); continue; }
      one.based = mark(ANSWERS.hide(source.text).text);
      const out: PrrAiOut = { key: one.node, thread: thread(now!, row, source.text!) };
      if (Number.isInteger(Number(row.id)) && Number(row.id) > 0) out.id = Number(row.id);
      if (row.path) out.path = row.path;
      if (row.line! > 0) out.line = row.line!;
      if (row.path) out.side = row.old ? 'LEFT' : 'RIGHT';
      ready.push({ one, out });
    }
    // cancelled, or the page was left, while the others were read
    const wanted = ready.filter(({ one }) => !one.stale());
    if (!wanted.length) return;
    const asked = wanted.map(({ one }) => one);
    const input: { pr: object; comments: PrrAiOut[]; request?: string } = { pr, comments: wanted.map(({ out }) => out) };
    const wish = asked.length === 1 ? (noted(asked[0]!.node) ? wished(asked[0]!.node) : asked[0]!.state.instruction).trim() : '';
    if (wish) input.request = wish;
    const reply = await send('improve', { input });
    if (!reply.ok) { asked.forEach((one) => { if (!one.stale()) stop(one, failure(reply)); }); return; }
    const job = { id: reply.job!, state: reply.state, wanted: new Set<string>() };
    asked.forEach((one) => {
      if (one.stale()) return;
      job.wanted.add(one.node);
      Object.assign(one.state, { job, asked: one.based });
      PRR.block.save(ctx!, { node_id: one.node }, { suggestion: savedValue(job.id, one.based) });
      draw(one.node);
    });
    if (!job.wanted.size) { send('cancel', { job: job.id }); return; }
    const result = await wait(job, () => asked.every((one) => one.stale()));
    if (result) asked.forEach((one) => { if (!one.stale()) finish(one.node, one.state, result); });
  }

  // {ok, output} or {ok: false, state, detail} of one job, for one comment
  function finish(node: string, state: PrrImprove, result: PrrAiResult) {
    state.running = false;
    if (result.ok) {
      const one = result.output!.results.find((r) => r.key === node);
      if (!one || one.error) state.problem = { tone: 'error', text: ((one && one.error) || WORDS.unusable) + ' Your comment has not changed.', button: 'retry' };
      else {
        const based = state.asked === undefined ? null : state.asked;
        state.undo = null;
        // what you typed into the suggestion is never replaced
        if (state.text != null && state.text !== state.original) Object.assign(state, { fresh: one.text, freshBased: based });
        else Object.assign(state, { text: one.text, original: one.text, based, fresh: null });
        say(node, 'AI suggestion ready');
      }
    } else if (result.state === 'cancelled') {
      PRR.block.save(ctx!, { node_id: node }, { suggestion: null });
      if (state.text == null) held.get(node)!.improve = null;
    } else if (result.state === 'lost') {
      forget(node);
      if (state.hidden) { held.get(node)!.improve = null; draw(node); return; }
      state.problem = { tone: 'warning', text: WORDS.lost, button: 'retry' };
    } else state.problem = failure(result);
    draw(node);
  }

  // a job for several comments runs on while one of them still wants it
  function drop(node: string, state: PrrImprove) {
    state.token++;
    const job = state.running && state.job;
    state.running = false;
    if (job && job.wanted.delete(node) && !job.wanted.size) send('cancel', { job: job.id });
  }

  function cancel(node: string) {
    const state = held.get(node) && held.get(node)!.improve;
    if (!state) return;
    drop(node, state);
    forget(node);
    draw(node);
    focusOn(node, 'improve', 'instruction');
  }

  // gone here before the save answers, or restore() picks the job up again
  function forget(node: string) {
    const saved = data() && data()!.data[node];
    if (saved) delete saved.suggestion;
    PRR.block.save(ctx!, { node_id: node }, { suggestion: null });
  }

  function dismiss(node: string) {
    const at = held.get(node), state = at && at.improve;
    if (!state) return;
    // a suggestion, with anything you typed into it, is only hidden
    if (state.text != null) {
      // once the text is in GitHub's box, watch() still has to see whether it is saved
      state.hidden = true;
      if (!state.updated) remember(node, state, true);
    } else {
      drop(node, state);
      at!.improve = null;
      if (savedOf(node).suggestion) forget(node);
    }
    draw(node);
    back(node, 'improve-comment');
  }

  // Puts the suggestion in GitHub's own edit box. The person presses GitHub's button.
  async function update(node: string) {
    const state = held.get(node) && held.get(node)!.improve;
    if (!state || state.sending || state.text == null || !state.text.trim()) return;
    drop(node, state);                  // a suggestion still on its way is no longer wanted
    state.sending = true;
    state.problem = null;
    draw(node);
    const comment = pendingMine(data(), node) && onPage(node);
    const source = comment ? await PRR.githubBox.raw(comment) : { ok: false as const, reason: WORDS.gone };
    let old = '', marks: string[] | undefined;
    let problem: PrrAiProblem | null = source.ok ? null : { tone: 'error', text: source.reason, button: 'copy' };
    const now = data();
    if (now && !pendingMine(now, node)) {
      const submitted = now.comments.some((r) => r.node_id === node);
      problem = { tone: 'warning', text: submitted ? WORDS.submitted : WORDS.gone, button: 'copy', ended: true };
    }
    if (source.ok) {
      const before = ANSWERS.hide(source.text);
      if (state.based != null && mark(before.text) !== state.based) problem = { tone: 'warning', text: WORDS.changed, button: 'improve' };
      else if (state.based == null) {
        // nothing to compare with: say so once, and the next press goes through
        state.based = mark(before.text);
        problem = { tone: 'warning', text: WORDS.unknown, button: null };
      } else {
        old = source.text!;
        marks = before.marks;
        const put = await PRR.githubBox.edit(comment!, ANSWERS.restore(state.text.trim(), marks), old);
        if (!put.ok) problem = { tone: 'error', text: put.reason, button: 'copy' };
      }
    }
    state.sending = false;
    if (problem) { state.problem = problem; draw(node); return; }
    const inBox = { said: 'The text is in GitHub\u2019s box.', message: 'Press Update comment or Save under GitHub\u2019s box to save it.' };
    Object.assign(state, { updated: inBox, hidden: false });
    draw(node);
    PRR.block.redraw();
    watch(node, state, ANSWERS.restore(state.text.trim(), marks!), old);
  }

  const boxOpen = (comment: PrrPageComment) => Array.from(comment.container.querySelectorAll('textarea')).some((t) => t.checkVisibility({ visibilityProperty: true }));
  const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
  // Followed until GitHub's box has closed: saved, cancelled, or saved as something else. Only you say a comment is Ready.
  async function watch(node: string, state: PrrImprove, sent: string, old: string) {
    const shown = state.updated;
    const stale = () => !live(node, 'improve', state) || state.updated !== shown;
    let reads = 0;
    while (!stale()) {
      await pause(POLL_MS);
      const comment = onPage(node);
      if (stale()) return;
      if (!comment || boxOpen(comment)) { reads = 0; continue; }
      const now = await PRR.block.refresh();
      if (stale()) return;
      if (!now || now.partial) continue;
      const row = pendingMine(now, node);
      // GitHub may answer with the old text for a moment after a save
      if (row && lines(row.body) === lines(old) && ++reads < 4) continue;
      if (row && lines(row.body) === lines(old)) {
        state.updated = null;                       // cancelled: the suggestion is offered again
        state.hidden = false;
        draw(node);
      } else {
        held.get(node)!.improve = null;
        forget(node);
        draw(node);
      }
      PRR.block.redraw();
      return;
    }
  }

  const marked = () => (data() ? data()!.comments.filter((r) => r.pending && r.mine && self.PRR_TRACKING.stateOf(data()!, r).status === 'improve') : []);
  P.marked = () => marked().length;
  // one job for all of them, up to the most one request holds at a time
  P.improveAll = async function () {
    const here = ctx;
    await PRR.block.refresh();
    if (!here || !PRR.block.on(here)) return;
    const all = marked().map((r) => r.node_id).filter((node) => {
      const state = held.get(node) && held.get(node)!.improve;
      if (state && state.hidden) { state.hidden = false; remember(node, state); draw(node); }
      return !state || (!state.running && state.text == null);
    });
    for (let done = 0; done < all.length && PRR.block.on(here); done += 50) await start(all.slice(done, done + 50), all.length > 50 ? done + ' of ' + all.length + ' done' : '');
  };
  P.openImprove = function (node: string) {
    const at = entry(node);
    if (!at.improve || at.improve.updated) at.improve = blank();
    if (at.improve.hidden) remember(node, at.improve);
    at.improve.hidden = false;
    draw(node);
    reveal(node, 'improve', at.improve.text != null ? 'suggestion' : 'instruction');
  };
  // `p` is a comment the page shows, as PRR.block.onPage() lists them, or its row or node id
  P.open = function (p: PrrAiTarget | null | undefined, kind: string) {
    const hit = p && (p as { container?: Element }).container ? PRR.block.hit((p as { container?: Element }).container!) : null;
    const node = hit ? hit.row.node_id : p && ((p as { node_id?: string }).node_id || p);
    if (typeof node !== 'string' || !rowOf(node)) return;
    if (kind === 'ask' && P.flags().ask) P.openAsk(node);
    else if (kind === 'improve' && P.flags().improve) P.openImprove(node);
  };

  // ---- Ask AI -------------------------------------------------------------------------------------------------------------------

  const unasked = (): PrrAsk => ({ question: '', asked: '', answers: [], running: false, job: null, problem: null, token: 0 });

  function askHandlers(node: string): PrrAiAskOn {
    const state = held.get(node)!.ask!;
    return {
      question: (value: string) => { state.question = value; },
      ask: () => question(node),
      retry: () => question(node),
      prefs: openPreferences,
      cancel: () => {
        state.token++;
        state.running = false;
        if (state.job) send('cancel', { job: state.job.id });
        PRR.block.save(ctx!, { node_id: node }, { asked: null });
        if (data() && data()!.data[node]) delete data()!.data[node]!.asked;
        state.job = null;
        state.question = state.question || state.asked;
        draw(node);
        focusOn(node, 'ask', 'question');
      },
      // closing keeps the job: its answer is found again when the box is opened
      close: () => {
        state.token++;
        // a question still on its way is not lost
        asks.set(node, { question: state.question || (state.running ? state.asked : ''), answers: state.answers });
        held.get(node)!.ask = null;
        draw(node);
        back(node, 'ask');
      },
      copy: (text?: string) => copy(node, text!)
    } as unknown as PrrAiAskOn;
  }

  function answered(node: string, state: PrrAsk, result: PrrAiResult, question: string) {
    state.running = false;
    const stop = (text: string) => Object.assign(state, { question: state.question || question, problem: { tone: 'error', text, button: 'retry' } });
    if (result.ok) {
      const one = result.output!.results.find((r) => r.key === node);
      if (!one || one.error) stop((one && one.error) || WORDS.unusable);
      else {
        state.answers.push({ question, answer: one.text!, job: state.job && state.job.id });
        say(node, 'Answer ready');
      }
    } else if (result.state === 'lost') {
      PRR.block.save(ctx!, { node_id: node }, { asked: null });
      if (data() && data()!.data[node]) delete data()!.data[node]!.asked;
      stop(WORDS.askLost);
    } else if (result.state !== 'cancelled') {
      Object.assign(state, { question: state.question || question, problem: failure(result, WORDS.askTimeout) });
    }
    draw(node);
  }

  async function question(node: string) {
    const state = held.get(node) && held.get(node)!.ask;
    const words = state ? state.question.trim() : '';
    if (!state || state.running || !words) return;
    const token = ++state.token;
    const stale = () => !live(node, 'ask', state) || state.token !== token;
    if (!rowOf(node)) return;
    Object.assign(state, { running: true, job: null, asked: words, question: '', problem: null });
    draw(node);
    say(node, 'AI is writing an answer');
    const now = await PRR.block.refresh();
    if (stale()) return;
    const row = rowOf(node);
    if (!row) { Object.assign(state, { running: false, question: words }); draw(node); return; }
    const said = PRR.block.entry(data()!, row, false);
    const out: PrrAiOut = { key: node, thread: thread(now || data()!, row, said.body) };
    if (Number.isInteger(Number(row.id)) && Number(row.id) > 0) out.id = Number(row.id);
    if (row.path) out.path = row.path;
    if (row.line! > 0) out.line = row.line!;
    if (row.path) out.side = row.old ? 'LEFT' : 'RIGHT';
    if (row.hunk) out.diff_hunk = row.hunk;
    if (said.convention) out.convention = said.convention;
    const reply = await send('ask', { input: { pr: pull(), comments: [out], request: words } });
    if (!reply.ok) {
      if (stale()) return;
      Object.assign(state, { running: false, question: state.question || words, problem: failure(reply, WORDS.askTimeout) });
      draw(node);
      return;
    }
    if (stale()) { send('cancel', { job: reply.job }); return; }
    PRR.block.save(ctx!, { node_id: node }, { asked: { job: reply.job!, question: words } });
    await follow(node, state, { id: reply.job!, state: reply.state }, words);
  }

  async function follow(node: string, state: PrrAsk, job: { id: string; state?: string }, question: string) {
    const token = state.token;
    const stale = () => !live(node, 'ask', state) || state.token !== token;
    state.job = job;
    const result = await wait(job, stale);
    if (result && !stale()) answered(node, state, result, question);
  }

  P.openAsk = function (node: string) {
    const at = entry(node);
    if (at.ask) { reveal(node, 'ask', 'question'); return; }
    const state = (at.ask = Object.assign(unasked(), asks.get(node)));
    draw(node);
    reveal(node, 'ask', 'question');
    const saved = savedOf(node).asked;
    if (!saved || state.answers.some((one) => one.job === saved.job)) return;
    Object.assign(state, { running: true, asked: saved.question });
    draw(node);
    follow(node, state, { id: saved.job, state: 'running' }, saved.question);
  };

  // ---- finding it all again -----------------------------------------------------------------------------------------------------

  async function resume(node: string, value: string) {
    const { id, based, closed } = savedJob(value);
    const state = (entry(node).improve = blank());
    state.asked = based;
    state.hidden = closed;
    const job = { id, state: 'running', wanted: new Set([node]) };
    Object.assign(state, { running: true, job });
    const token = state.token;
    const stale = () => !live(node, 'improve', state) || state.token !== token;
    draw(node);
    const result = await wait(job, stale);
    if (result && !stale()) finish(node, state, result);
  }

  function restore() {
    const now = data();
    if (!P.flags().improve || !now) return;
    now.comments.forEach((row) => {
      const job = savedOf(row.node_id).suggestion;
      if (job && row.mine && !(held.get(row.node_id) || {} as Partial<PrrAiHeld>).improve) resume(row.node_id, job);
    });
  }

  // Called with every drawing of the comments. Asks about the AI only while a switch is on.
  P.refresh = async function (context: PrrPageCtx) {
    ctx = context;
    if (!self.PRR_SETTINGS) return;
    let settings: { improve?: boolean; ask?: boolean } | null = null;
    try { settings = await self.PRR_SETTINGS.read(); } catch (e) { return; }
    const was = JSON.stringify([P.flags(), P.notReady()]);
    switchedOff = settings.improve === false;
    on = { improve: settings.improve !== false, ask: settings.ask !== false };
    const now = data();
    if ((on.improve || on.ask) && now && Date.now() - askedAt > ASK_AGAIN_MS && !(askedAt && document.hidden)) {
      askedAt = Date.now();
      const found = (name: PrrAiKind, yes: boolean) => {
        if (yes === available[name]) return;
        available[name] = yes;
        changed();
        restore();
      };
      // only a definite answer takes a button away: a check that failed or timed out says nothing
      send('hello').then((r) => {
        const state = (r.ok ? r.ai && r.ai.state : r.state) || '';
        const no = UI.errors.inPreferences(state);
        if (state === 'ready' || no) {
          const before = unconnected;
          unconnected = no || !r.ai!.jobs.includes('improve');
          if (before !== unconnected) changed();
        }
        if (!['ready', 'none', 'permission'].includes(state)) return;
        (['improve', 'ask'] as const).forEach((name) => found(name, state === 'ready' && r.ai!.jobs.includes(name)));
      });
    }
    if (was !== JSON.stringify([P.flags(), P.notReady()])) changed();
    restore();
  };
  function changed() {
    held.forEach((_, node) => draw(node));
    PRR.block.redraw();
  }

  P.reset = function () {
    // switched off: jobs still waiting their turn are not wanted. Leaving the page keeps them, to be found again.
    const off = PRR.flag && PRR.flag.on === false;
    held.forEach((at) => {
      if (at.improve) {
        const state = at.improve;
        state.token++;
        if (off && state.running && state.job && state.job.state === 'waiting') send('cancel', { job: state.job.id });
      }
      if (at.ask) {
        const state = at.ask;
        state.token++;
        if (off && state.running && state.job && state.job.state === 'waiting') send('cancel', { job: state.job.id });
      }
    });
    held.clear();
    if (off) asks.clear();
    askedAt = 0;
    available = { improve: false, ask: false };
  };
})(self.PRR);
