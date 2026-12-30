// Improve with AI on a comment: what each comment's boxes hold, and the jobs behind them. The service worker holds the
// jobs, so a suggestion is found again after a reload. Nothing here writes to GitHub.
interface PrrAiFlags { improve: boolean }
type PrrAiTarget = string | { container?: Element; node_id?: string };
interface PrrImprove {
  running: boolean; job: { id: string; state?: string; wanted: Set<string> } | null;
  text: string | null; problem: PrrAiProblem | null; token: number; hidden: boolean; progress?: string | undefined;
}
interface PrrAiHeld { stage?: string; improve: PrrImprove | null; node: HTMLElement | null; said: { node: HTMLElement; say(words: string): void } | null; body?: HTMLElement; row?: HTMLElement; fresh?: boolean }
interface PrrAiTaken { node: string; state: PrrImprove; stale: () => boolean }
interface PrrAiOut { key: string; thread: { author: string; mine: boolean; body: string }[]; id?: number; path?: string; line?: number; side?: string; annotations?: string; }
interface PrrAiResult { ok: boolean; state?: string; detail?: string; output?: { results: { key: string; text?: string; error?: string }[] } }
interface PrrAiJobReply extends PrrAiResult { job?: string; result?: PrrAiResult; ai?: { state: string; name?: string; jobs: string[] } }
interface Prr {
  ai: {
    flags(): PrrAiFlags;
    box(node: string): HTMLElement | null;
    provider: { send(type: string, fields?: object): Promise<PrrAiJobReply>; pull(): { url: string; head_sha?: string } };
    marked(): number;
  stop(node: string): void;
    improveAll(): Promise<void>;
    openImprove(node: string): void;
    stage(node: string): string;
    actions(node: string): HTMLElement | null;
    improving(node: string): boolean;
    rewrite(node: string): void;
    open(p: PrrAiTarget | null | undefined, kind: string): void;
    refresh(context: PrrPageCtx): Promise<void>;
    reset(): void;
  };
}
(function (PRR) {
  'use strict';
  if (PRR.ai) return;
  const UI = self.PRRUI;
  const { el, announcer } = UI.kit;
  const P = (PRR.ai = {} as Prr['ai']);
  const ASK_AGAIN_MS = 60000;
  const WORDS = {
    timeout: 'The agent took too long. Your comment has not changed.',
    unusable: 'The agent\u2019s answer could not be used.',
    lost: 'The answer was lost when the extension restarted. Your comment has not changed.',
    submitted: 'This comment is no longer pending. Nothing was changed.',
    gone: 'This comment is no longer on the page.'
  };

  let available: PrrAiFlags = { improve: false }, askedAt = 0, ctx: PrrPageCtx | null = null;
  const held = new Map<string, PrrAiHeld>();      // node id -> { improve, ask, node, said }

  const data = () => PRR.block.state().data;
  const rowOf = (node: string) => (data() ? data()!.comments.find((r) => r.node_id === node) : null);
  const savedOf = (node: string): PrrKeptShown => (data() && data()!.data[node]) || {};

  function entry(node: string): PrrAiHeld {
    if (!held.has(node)) held.set(node, { improve: null, node: null, said: null });
    return held.get(node)!;
  }
  const live = (node: string, state: PrrImprove) => held.has(node) && held.get(node)!.improve === state;

  P.flags = () => ({ improve: !PRR.isOff() && available.improve });
  // the part that goes under the comment, the same element from one drawing of the block to the next
  P.box = function (node: string) {
    const at = held.get(node);
    return at && at.improve && !at.improve.hidden && P.flags().improve ? at.node : null;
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
    return (state.running ? 'running' : '') + (state.text != null ? 'suggested' : '');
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
    const flags = P.flags(), stage = P.stage(node);
    const moved = at.stage !== stage;
    at.stage = stage;
    const parts: HTMLElement[] = [];
    if (at.improve && !at.improve.hidden && flags.improve) {
      const part = el('div', { 'data-kind': 'improve' }, UI.aiPanel.improve(at.improve, improveHandlers(node)));
      parts.push(part);
    }
    at.body!.replaceChildren(...parts);
    if (at.row) { at.row.replaceChildren(); if (at.row.isConnected) take(at); }
    if (moved || at.fresh || !parts.length || !at.node.isConnected) { at.fresh = !parts.length; PRR.block.redraw(); }
    if (focused) {
      const box = at.body!.querySelector('[data-kind="' + focused[0] + '"]');
      const next = box && (at.row?.querySelector<HTMLElement>('[data-at="' + focused[1] + '"]') || box.querySelector<HTMLElement>('[data-at="' + focused[1] + '"]') || box.querySelector<HTMLElement>('button:not([data-at="close"])'));
      if (next) next.focus({ preventScroll: true });
    }
  }
  function focusOn(node: string, name: string) {
    const at = held.get(node);
    const target = at && at.body && (at.row?.querySelector<HTMLElement>('[data-at="' + name + '"]') || at.body.querySelector<HTMLElement>('[data-kind="improve"] [data-at="' + name + '"]'));
    if (target) target.focus({ preventScroll: true });
  }
  function reveal(node: string, name: string) {
    focusOn(node, name);
    const at = held.get(node);
    const box = at && at.body && at.body.querySelector('[data-kind="improve"]');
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
  const openPreferences = () => self.PRR_SWITCH.send({ v: PRR.contract.version, type: PRR.contract.message.OPEN_OPTIONS, section: 'h-ai' });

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

  const blank = (): PrrImprove => ({ running: false, job: null, text: null, problem: null, token: 0, hidden: false });

  function improveHandlers(node: string): PrrAiImproveOn {
    const state = held.get(node)!.improve!;
    return {
      retry: () => start([node]),
      improve: () => start([node]),
      cancel: () => cancel(node),
      close: () => dismiss(node),
      prefs: openPreferences,
      copy: () => copy(node, state.text!)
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

  // the saved value: the job id, then whether you closed it. Older values also hold `=h…`, which is not read.
  const SAVED = /^(.*?)(?:=h[0-9a-z]+)?(=x)?$/;
  const savedJob = (value: string) => { const [, id, closed] = SAVED.exec(value)!; return { id: id!, closed: !!closed }; };
  const savedValue = (id: string, closed?: boolean) => id + (closed ? '=x' : '');
  function remember(node: string, state: PrrImprove, closed?: boolean) {
    if (state.job && savedOf(node).suggestion) PRR.block.save(ctx!, { node_id: node }, { suggestion: savedValue(state.job.id, closed) });
  }

  // One press, one job: for one comment, or for every marked one.
  // what you said should change: your annotations on the comment
  const wished = (node: string) => (rowOf(node) && savedOf(node).request) || '';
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
      Object.assign(state, { running: true, job: null, problem: null, hidden: false, progress });
      taken.push({ node, state, stale: () => !live(node, state) || state.token !== token });
      draw(node);
      say(node, 'The agent is writing a suggestion');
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
      const out: PrrAiOut = { key: one.node, thread: thread(now!, row, source.text!) };
      if (Number.isInteger(Number(row.id)) && Number(row.id) > 0) out.id = Number(row.id);
      if (row.path) out.path = row.path;
      if (row.line! > 0) out.line = row.line!;
      if (row.path) out.side = row.old ? 'LEFT' : 'RIGHT';
      const notes = wished(one.node).trim();
      if (notes) out.annotations = notes;
      ready.push({ one, out });
    }
    // cancelled, or the page was left, while the others were read
    const wanted = ready.filter(({ one }) => !one.stale());
    if (!wanted.length) return;
    const asked = wanted.map(({ one }) => one);
    const input = { pr, comments: wanted.map(({ out }) => out) };
    const reply = await send('improve', { input });
    if (!reply.ok) { asked.forEach((one) => { if (!one.stale()) stop(one, failure(reply)); }); return; }
    const job = { id: reply.job!, state: reply.state, wanted: new Set<string>() };
    asked.forEach((one) => {
      if (one.stale()) return;
      job.wanted.add(one.node);
      one.state.job = job;
      PRR.block.save(ctx!, { node_id: one.node }, { suggestion: savedValue(job.id) });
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
        state.text = one.text!;
        say(node, 'Suggestion ready');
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
    focusOn(node, 'instruction-go');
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
    // a suggestion is only hidden
    if (state.text != null) {
      state.hidden = true;
      remember(node, state, true);
    } else {
      drop(node, state);
      at!.improve = null;
      if (savedOf(node).suggestion) forget(node);
    }
    draw(node);
    back(node, 'improve-comment');
  }

  const marked = () => (data() ? data()!.comments.filter((r) => r.pending && r.mine && self.PRR_TRACKING.stateOf(data()!, r).status === 'improve') : []);
  P.marked = () => marked().length;
  P.stop = (node: string) => cancel(node);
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
    if (!at.improve) at.improve = blank();
    if (at.improve.hidden) remember(node, at.improve);
    at.improve.hidden = false;
    draw(node);
    reveal(node, at.improve.text != null ? 'close' : 'instruction-go');
  };
  // `p` is a comment the page shows, as PRR.block.onPage() lists them, or its row or node id
  P.open = function (p: PrrAiTarget | null | undefined, kind: string) {
    const hit = p && (p as { container?: Element }).container ? PRR.block.hit((p as { container?: Element }).container!) : null;
    const node = hit ? hit.row.node_id : p && ((p as { node_id?: string }).node_id || p);
    if (typeof node !== 'string' || !rowOf(node)) return;
    if (kind === 'improve' && P.flags().improve) P.openImprove(node);
  };

  // ---- finding it all again -----------------------------------------------------------------------------------------------------

  async function resume(node: string, value: string) {
    const { id, closed } = savedJob(value);
    const state = (entry(node).improve = blank());
    state.hidden = closed;
    const job = { id, state: 'running', wanted: new Set([node]) };
    Object.assign(state, { running: true, job });
    const token = state.token;
    const stale = () => !live(node, state) || state.token !== token;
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

  // Called with every drawing of the comments.
  P.refresh = async function (context: PrrPageCtx) {
    ctx = context;
    if (data() && Date.now() - askedAt > ASK_AGAIN_MS && !(askedAt && document.hidden)) {
      askedAt = Date.now();
      // only a definite answer takes a button away: a check that failed or timed out says nothing
      send('hello').then((r) => {
        const state = (r.ok ? r.ai && r.ai.state : r.state) || '';
        if (!['ready', 'none', 'permission'].includes(state)) return;
        const yes = state === 'ready' && r.ai!.jobs.includes('improve');
        const name = state === 'ready' ? r.ai!.name || '' : '';
        if (yes === available.improve && name === (PRR.agentName || '')) return;
        PRR.agentName = name;
        available.improve = yes;
        changed();
        restore();
      });
    }
    restore();
  };
  function changed() {
    held.forEach((_, node) => draw(node));
    PRR.block.redraw();
  }

  P.reset = function () {
    // switched off: held jobs are not wanted. Leaving the page keeps them, to be found again.
    const off = PRR.flag && PRR.flag.on === false;
    held.forEach((at) => {
      if (at.improve) {
        const state = at.improve;
        state.token++;
        if (off && state.running && state.job && state.job.state === 'waiting') send('cancel', { job: state.job.id });
      }
    });
    held.clear();
    askedAt = 0;
    available = { improve: false };
  };
})(self.PRR);
