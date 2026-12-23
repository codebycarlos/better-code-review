// Improve with AI and Ask AI on a comment: what each comment's boxes hold, and the jobs behind them. The jobs run in the helper,
// so a suggestion is found again after a reload. The only write to GitHub from here is Update comment, on your own pending comment.
(function (PRR) {
  'use strict';
  if (PRR.ai) return;
  const UI = self.PRRUI, ANSWERS = self.PRR_ANSWERS;
  const { el, announcer } = UI.kit;
  const P = (PRR.ai = {});
  const ASK_AGAIN_MS = 60000;
  const WORDS = {
    timeout: 'The AI took too long. Your comment has not changed.',
    unusable: 'The AI\u2019s answer could not be used. Your comment has not changed.',
    login: 'The AI is not signed in. Open a terminal and sign in to your AI command.',
    plan: 'Your AI plan has run out for now. Your text is kept.',
    failed: 'The AI did not finish. Your comment has not changed.',
    unreachable: 'GitHub could not be reached. Your text is kept.',
    submitted: 'Your review was submitted. Nothing was written.',
    gone: 'This comment is no longer on GitHub. Your text is kept.'
  };

  let on = { improve: false, ask: false }, available = false, askedAt = 0, ctx = null;
  const held = new Map();          // node id -> { improve, ask, node, said }

  const op = () => PRR.contract.op;
  const client = () => self.PRR_AI.client(PRR.block.ask);
  const place = (more) => Object.assign({ owner: ctx.owner, repo: ctx.repo, pr: ctx.pr }, more);
  const data = () => PRR.block.state().data;
  const rowOf = (node) => (data() ? data().comments.find((r) => r.node_id === node) : null);
  const savedOf = (node) => (data() && data().data[node]) || {};
  const ready = () => available && !PRR.isOff();

  function entry(node) {
    if (!held.has(node)) held.set(node, { improve: null, ask: null, node: null, said: null });
    return held.get(node);
  }
  const live = (node, kind, state) => held.has(node) && held.get(node)[kind] === state;

  P.flags = () => ({ improve: ready() && on.improve, ask: ready() && on.ask });
  // the part that goes under the comment, the same element from one drawing of the block to the next
  P.box = function (node) {
    const at = held.get(node), flags = P.flags();
    return at && ((at.improve && flags.improve) || (at.ask && flags.ask)) ? at.node : null;
  };

  // ---- drawing ------------------------------------------------------------------------------------------------------------------

  function draw(node) {
    const at = held.get(node);
    if (!at) return;
    if (!at.node) {
      const said = announcer();
      at.said = said;
      at.body = el('div', {});
      at.node = el('div', { class: 'prr-ai-box' }, at.body, said.node);
      at.fresh = true;
    }
    const where = at.node.getRootNode();
    const active = where.activeElement;
    const focused = active && at.node.contains(active) ? [active.closest('[data-kind]').dataset.kind, active.dataset.at] : null;
    const flags = P.flags();
    const parts = [];
    if (at.improve && flags.improve) parts.push(wrap('improve', UI.aiPanel.improve(at.improve, improveHandlers(node))));
    if (at.ask && flags.ask) parts.push(wrap('ask', UI.aiPanel.ask(at.ask, askHandlers(node))));
    parts.forEach((part) => {
      const kind = part.dataset.kind;
      const old = at.body.querySelector('[data-kind="' + kind + '"]');
      UI.aiPanel.keep(old || el('div', {}), part, at[kind], (was, now) => was.value !== now.value);
    });
    at.body.replaceChildren(...parts);
    if (at.fresh || !parts.length || !at.node.isConnected) { at.fresh = !parts.length; PRR.block.redraw(); }
    if (focused) {
      const box = at.body.querySelector('[data-kind="' + focused[0] + '"]');
      const next = box && (box.querySelector('[data-at="' + focused[1] + '"]') || box.querySelector('input, textarea, button'));
      if (next) next.focus({ preventScroll: true });
    }
  }
  const wrap = (kind, node) => el('div', { 'data-kind': kind }, node);
  function focusOn(node, kind, name) {
    const at = held.get(node);
    const target = at && at.body && at.body.querySelector('[data-kind="' + kind + '"] [data-at="' + name + '"]');
    if (target) target.focus({ preventScroll: true });
  }
  function reveal(node, kind, name) {
    focusOn(node, kind, name);
    const at = held.get(node);
    const box = at && at.body && at.body.querySelector('[data-kind="' + kind + '"]');
    if (box) box.scrollIntoView({ block: 'nearest' });
  }
  const say = (node, words) => { const at = held.get(node); if (at && at.said) at.said.say(words); };
  async function copy(node, text) {
    let done = true;
    try { await navigator.clipboard.writeText(text); } catch (e) { done = false; }
    say(node, done ? 'Copied' : UI.notice.WORDS.copy);
    return done;
  }
  const back = (node, name) => { if (PRR.block.focusBack) PRR.block.focusBack(node, name); };

  // ---- what a job or a reply that failed means -----------------------------------------------------------------------------------

  function failure(reply, retry) {
    if (reply.job_state !== 'failed') return { tone: 'error', text: reply.message || (reply.state === 'github' ? WORDS.unreachable : UI.errors.words(reply)), button: retry };
    const detail = String(reply.detail || '');
    if (reply.code === 'timeout') return { tone: 'error', text: WORDS.timeout, button: retry };
    if (reply.code === 'empty' || reply.code === 'too-long') return { tone: 'error', text: WORDS.unusable, button: retry };
    if (/log(ged)? ?in|sign(ed)? ?in|authenticat|credential|api key/i.test(detail)) return { tone: 'error', text: WORDS.login, button: retry };
    if (/limit|quota|credit/i.test(detail)) return { tone: 'warning', text: WORDS.plan, button: retry };
    return { tone: 'error', text: WORDS.failed, button: retry };
  }
  const read = (text) => { try { return JSON.parse(text) || {}; } catch (e) { return {}; } };

  // Starts a job and follows it. `stale()` true: the box it was for has been closed or cancelled.
  async function run(node, kind, state, input, stale) {
    const reply = await client().start(input);
    if (!reply.ok || reply.started === false) return reply;
    if (stale()) { client().cancel(reply.job); return null; }
    state.job = reply.job;
    state.jobState = reply.job_state;
    if (kind === 'improve') await PRR.block.save(ctx, { node_id: node }, { suggestion: reply.job });
    return watch(state, reply.job, stale);
  }
  const watch = (state, job, stale) => client().wait(job, { stopped: stale, onState: (now) => { state.jobState = now; } });

  // ---- Improve with AI ----------------------------------------------------------------------------------------------------------

  const blank = () => ({ instruction: '', running: false, job: null, text: null, original: null, based: '', fresh: null, problem: null, updated: null, sending: false, token: 0 });

  function improveHandlers(node) {
    const state = held.get(node).improve;
    return {
      instruction: (value) => { state.instruction = value; },
      text: (value) => { state.text = value; },
      start: () => start(node),
      retry: () => start(node),
      improve: () => start(node),
      cancel: () => cancel(node),
      update: () => update(node),
      undo: () => undo(node),
      close: () => dismiss(node),
      copy: (text) => copy(node, text != null ? text : state.text),
      useFresh: () => { Object.assign(state, { text: state.fresh, original: state.fresh, based: state.freshBased, fresh: null }); draw(node); focusOn(node, 'improve', 'suggestion'); }
    };
  }

  async function start(node, known, queue) {
    const at = entry(node);
    const state = at.improve || (at.improve = blank());
    if (state.running) return;
    const again = state.ran === true;
    const token = ++state.token;
    const stale = () => !live(node, 'improve', state) || state.token !== token;
    Object.assign(state, { running: true, ran: true, job: null, jobState: null, problem: null, updated: null });
    draw(node);
    const now = known || await PRR.block.refresh();
    if (stale()) return;
    const row = now && !now.partial ? now.comments.find((r) => r.node_id === node) : null;
    if (!row || !row.pending || !row.mine) {
      const reason = !now || now.partial ? 'unreachable' : !row ? 'gone' : 'submitted';
      state.running = false;
      state.problem = { tone: reason === 'unreachable' ? 'error' : 'warning', text: WORDS[reason], button: reason === 'unreachable' ? 'retry' : state.text != null ? 'copy' : null };
      draw(node);
      return;
    }
    const job = () => (stale() ? null : run(node, 'improve', state, place({ kind: 'improve', comment: node, again, body: row.body, instruction: state.instruction }), stale));
    const reply = await (queue ? queue(job) : job());
    if (reply && !stale()) finish(node, state, reply);
  }

  function finish(node, state, reply) {
    state.running = false;
    state.ran = true;
    if (reply.job_state === 'done') {
      const body = String(read(reply.about).body || '');
      const answer = ANSWERS.improve(reply.answer, body);
      if (!answer.ok) state.problem = { tone: 'error', text: WORDS.unusable, button: 'retry' };
      else {
        const text = ANSWERS.hide(answer.comment).text;
        // what you typed into the suggestion is never replaced
        if (state.text != null && state.text !== state.original) Object.assign(state, { fresh: text, freshBased: body });
        else Object.assign(state, { text, original: text, based: body, fresh: null });
        say(node, 'AI suggestion ready');
      }
      const row = rowOf(node);
      if (answer.ok && row && !row.pending) state.problem = { tone: 'warning', text: WORDS.submitted, button: 'copy' };
    } else if (reply.job_state === 'cancelled' || reply.job_state === 'gone') {
      PRR.block.save(ctx, { node_id: node }, { suggestion: null });
      if (state.text == null) held.get(node).improve = null;
    } else state.problem = failure(reply, 'retry');
    draw(node);
  }

  function cancel(node) {
    const state = held.get(node) && held.get(node).improve;
    if (!state) return;
    state.token++;
    state.running = false;
    if (state.job) client().cancel(state.job);
    forget(node);
    draw(node);
    focusOn(node, 'improve', 'instruction');
  }

  // gone here before the save answers, or restore() picks the job up again
  function forget(node) {
    const saved = data() && data().data[node];
    if (saved) delete saved.suggestion;
    PRR.block.save(ctx, { node_id: node }, { suggestion: null });
  }

  function dismiss(node) {
    const at = held.get(node), state = at && at.improve;
    if (!state) return;
    state.token++;
    if (state.running && state.job) client().cancel(state.job);
    at.improve = null;
    if (savedOf(node).suggestion) forget(node);
    draw(node);
    back(node, 'improve');
  }

  async function write(node, state, text, seen) {
    state.sending = true;
    state.problem = null;
    draw(node);
    const reply = await PRR.block.ask(op().COMMENT_UPDATE, place({ node_id: node, text, seen }));
    state.sending = false;
    if (!reply.ok) state.problem = { tone: 'error', text: reply.state === 'github' ? WORDS.unreachable : UI.errors.words(reply), button: state.updated ? null : 'update' };
    else if (!reply.updated) {
      const button = { changed: 'improve', submitted: 'copy', gone: 'copy' }[reply.reason] || null;
      state.problem = { tone: button ? 'warning' : 'error', text: reply.message, button };
    } else {
      const row = rowOf(node);
      if (row) row.body = reply.body;
      if (data()) data().data[node] = Object.assign({}, data().data[node], { status: 'ready', suggestion: undefined });
      return reply;
    }
    draw(node);
    return null;
  }

  async function update(node) {
    const state = held.get(node) && held.get(node).improve;
    if (!state || state.sending || state.text == null || !state.text.trim()) return;
    state.token++;                      // a suggestion still on its way is no longer wanted
    if (state.running && state.job) client().cancel(state.job);
    state.running = false;
    const seen = state.based, status = savedOf(node).status || '';
    const reply = await write(node, state, ANSWERS.restore(state.text.trim(), ANSWERS.hide(seen).marks), seen);
    if (!reply) return;
    Object.assign(state, { text: null, original: null, fresh: null, updated: { message: reply.message, undo: reply.message ? null : { text: seen, seen: reply.body, status } } });
    draw(node);
    PRR.block.redraw();
    focusOn(node, 'improve', 'undo');
  }

  async function undo(node) {
    const state = held.get(node) && held.get(node).improve;
    if (!state || state.sending || !state.updated || !state.updated.undo) return;
    const { text, seen, status } = state.updated.undo;
    const reply = await write(node, state, text, seen);
    if (!reply) return;
    if (status !== 'ready') await PRR.block.save(ctx, { node_id: node }, { status });
    state.updated = { said: 'Your earlier text is back.', message: reply.message || 'Reload the page to see it on GitHub.', undo: null };
    draw(node);
    PRR.block.redraw();
  }

  const marked = () => (data() ? data().comments.filter((r) => r.pending && r.mine && savedOf(r.node_id).status === 'improve') : []);
  P.marked = () => marked().length;
  // one job for each; the helper runs three at a time and the rest wait, so they carry on after a reload
  P.improveAll = async function () {
    const now = await PRR.block.refresh();
    marked().forEach((row) => {
      const state = held.get(row.node_id) && held.get(row.node_id).improve;
      if (state && (state.running || state.text != null)) return;
      if (state) state.updated = null;
      start(row.node_id, now, self.PRR_AI.bulk);
    });
  };
  P.openImprove = function (node) {
    const at = entry(node);
    if (!at.improve || at.improve.updated) at.improve = blank();
    draw(node);
    reveal(node, 'improve', at.improve.text != null ? 'suggestion' : 'instruction');
  };
  // `p` is a comment the page shows, as PRR.block.onPage() lists them, or its row or node id
  P.open = function (p, kind) {
    const hit = p && p.container ? PRR.block.hit(p.container) : null;
    const node = hit ? hit.row.node_id : p && (p.node_id || p);
    if (typeof node !== 'string' || !rowOf(node)) return;
    if (kind === 'ask' && P.flags().ask) P.openAsk(node);
    else if (kind === 'improve' && P.flags().improve) P.openImprove(node);
  };

  // ---- Ask AI -------------------------------------------------------------------------------------------------------------------

  const unasked = () => ({ question: '', asked: '', answers: [], running: false, job: null, problem: null, token: 0 });

  function askHandlers(node) {
    const state = held.get(node).ask;
    return {
      question: (value) => { state.question = value; },
      ask: () => question(node),
      retry: () => question(node),
      cancel: () => {
        state.token++;
        state.running = false;
        if (state.job) client().cancel(state.job);
        state.question = state.question || state.asked;
        draw(node);
        focusOn(node, 'ask', 'question');
      },
      // closing keeps the job: its answer is found again when the box is opened
      close: () => { state.token++; held.get(node).ask = null; draw(node); back(node, 'ask'); },
      copy: (text) => copy(node, text)
    };
  }

  function answered(node, state, reply) {
    state.running = false;
    const about = read(reply.about);
    if (reply.job_state === 'done') {
      const answer = ANSWERS.ask(reply.answer, reply.supplied);
      if (!answer.ok) Object.assign(state, { question: state.question || about.question || '', problem: { tone: 'error', text: WORDS.unusable, button: 'retry' } });
      else {
        state.answers.push({ question: about.question || '', answer: answer.answer, parts: linked(answer, about.head), unchecked: answer.unchecked });
        say(node, 'Answer ready');
      }
    } else if (reply.job_state !== 'cancelled' && reply.job_state !== 'gone') {
      Object.assign(state, { question: state.question || about.question || state.asked, problem: failure(reply, 'retry') });
    }
    draw(node);
  }

  function linked(answer, head) {
    const parts = [];
    let rest = answer.answer;
    answer.links.forEach((link) => {
      // not the start of a longer number, which may be a reference that did not check out
      const at = rest.search(new RegExp(link.text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?!\\d)'));
      if (at < 0 || !/^[0-9a-f]{40}$/.test(head)) return;
      const lines = '#L' + link.line + (link.end !== link.line ? '-L' + link.end : '');
      parts.push(rest.slice(0, at), { text: link.text, href: 'https://github.com/' + ctx.owner + '/' + ctx.repo + '/blob/' + head + '/' + link.path.split('/').map(encodeURIComponent).join('/') + lines });
      rest = rest.slice(at + link.text.length);
    });
    parts.push(rest);
    return parts;
  }

  async function question(node) {
    const state = held.get(node) && held.get(node).ask;
    const words = state ? state.question.trim() : '';
    if (!state || state.running || !words) return;
    const token = ++state.token;
    const stale = () => !live(node, 'ask', state) || state.token !== token;
    if (!rowOf(node)) return;
    Object.assign(state, { running: true, job: null, jobState: null, asked: words, question: '', problem: null });
    draw(node);
    await PRR.block.refresh();
    if (stale()) return;
    const row = rowOf(node);
    if (!row) { Object.assign(state, { running: false, question: words }); draw(node); return; }
    const said = PRR.block.entry(data(), row, false);
    const reply = await run(node, 'ask', state, place({ kind: 'ask', comment: node, again: true, question: words, path: row.path, line: row.line,
      body: said.body, author: said.author, replies: said.replies, convention: said.convention, diff_hunk: row.hunk || '', head: PRR.anchors.head() }), stale);
    if (!reply || stale()) return;
    if (!reply.ok || reply.started === false) {
      Object.assign(state, { running: false, question: state.question || words, problem: failure(reply, 'retry') });
      draw(node);
    } else answered(node, state, reply);
  }

  async function follow(node, state, job) {
    const token = ++state.token;
    const stale = () => !live(node, 'ask', state) || state.token !== token;
    const reply = await watch(state, job, stale);
    if (reply && !stale()) answered(node, state, reply);
  }

  P.openAsk = async function (node) {
    const at = entry(node);
    if (at.ask) { reveal(node, 'ask', 'question'); return; }
    const state = (at.ask = unasked());
    draw(node);
    reveal(node, 'ask', 'question');
    const found = await client().find('ask', node);
    if (!found || !live(node, 'ask', state) || state.running) return;
    if (found.job_state === 'done') answered(node, state, found);
    else if (found.job_state === 'waiting' || found.job_state === 'running') {
      Object.assign(state, { running: true, job: found.job, jobState: found.job_state, asked: read(found.about).question || '' });
      draw(node);
      follow(node, state, found.job);
    }
  };

  // ---- finding it all again -----------------------------------------------------------------------------------------------------

  async function resume(node, job) {
    const state = (entry(node).improve = blank());
    Object.assign(state, { running: true, job });
    const token = state.token;
    const stale = () => !live(node, 'improve', state) || state.token !== token;
    draw(node);
    const reply = await watch(state, job, stale);
    if (reply && !stale()) finish(node, state, reply);
  }

  function restore() {
    const now = data();
    if (!ready() || !on.improve || !now || now.partial) return;
    now.comments.forEach((row) => {
      const job = savedOf(row.node_id).suggestion;
      if (job && row.mine && !(held.get(row.node_id) || {}).improve) resume(row.node_id, job);
    });
  }

  // Called with every drawing of the comments. Asks the helper about the AI command only while a switch is on.
  P.refresh = async function (context) {
    ctx = context;
    if (!self.PRR_SETTINGS || !self.PRR_AI) return;
    let settings = null;
    try { settings = await self.PRR_SETTINGS.read(); } catch (e) { return; }
    const was = JSON.stringify(P.flags());
    on = { improve: settings.improve !== false, ask: settings.ask !== false };
    const now = data();
    if ((on.improve || on.ask) && now && !now.partial && Date.now() - askedAt > ASK_AGAIN_MS) {
      askedAt = Date.now();
      client().available().then((yes) => {
        if (yes === available) return;
        available = yes;
        changed();
        restore();
      });
    }
    if (was !== JSON.stringify(P.flags())) changed();
    restore();
  };
  function changed() {
    held.forEach((_, node) => draw(node));
    PRR.block.redraw();
  }

  P.reset = function () {
    // switched off: jobs still waiting their turn are not wanted. Leaving the page keeps them, to be found again.
    const off = PRR.flag && PRR.flag.on === false;
    held.forEach((at) => [at.improve, at.ask].forEach((state) => {
      if (!state) return;
      state.token++;
      if (off && state.running && state.job && state.jobState === 'waiting') client().cancel(state.job);
    }));
    held.clear();
    askedAt = 0;
    available = false;
  };
})(self.PRR);
