// Draft reply with AI, the drafts your coding session saved, Check with AI if addressed and Review new commits.
// Reply is the one thing here that others see. It goes only from a real press of that button, and is never sent again by itself.
(function (PRR) {
  'use strict';
  if (PRR.reply) return;
  const UI = self.PRRUI;
  const { el, announcer } = UI.kit;
  const R = (PRR.reply = {});
  const ASK_AGAIN_MS = 60000, BATCH = 10, SAVE_AFTER_MS = 600;
  const BOT = /coderabbit|\[bot\]$|\bbot\b/i;
  const HIDDEN = /(nitpick|outside diff range|duplicate|additional) comments? \(\d+\)/i;
  const NO_PRESS = 'We could not confirm it was sent. Check the thread before you try again.';

  let ctx = null, on = { draft: false, check: false }, available = false, askedAt = 0, loadedFor = null, since = null;
  const held = new Map();          // node id -> { draft, check, node, body, said }

  const op = () => PRR.contract.op;
  const client = () => self.PRR_AI.client(PRR.block.ask);
  const place = (more) => Object.assign({ owner: ctx.owner, repo: ctx.repo, pr: ctx.pr }, more);
  const data = () => PRR.block.state().data;
  const rowOf = (node) => (data() ? data().comments.find((r) => r.node_id === node) : null);
  const helper = () => !!data() && !data().partial;
  const isOpen = () => helper() && data().state === 'open';

  R.flags = () => {
    const live = helper() && !PRR.isOff();
    return { draft: live && available && on.draft, check: live && available && on.check };
  };

  function entry(node) {
    if (!held.has(node)) held.set(node, { draft: null, check: null, node: null });
    return held.get(node);
  }
  // kept on screen with the setting on, even with no AI command: a session's saved draft still waits
  const shows = (at) => ({ draft: !!at.draft && on.draft, check: R.flags().check });

  function savedAnswer(node) {
    const ai = data() && (data().data[node] || {}).ai;
    return ai ? Object.assign({}, ai, { old: !!since && since.head !== ai.sha }) : null;
  }

  // ---- which comments -------------------------------------------------------------------------------------------------------------

  const lastPosted = (row) => data().comments.filter((r) => r.thread === row.thread && !r.pending).pop() || row;
  // a comment with no line has no thread to reply in
  const waiting = () => (isOpen() ? PRR.block.waiting(data()).filter((r) => r.thread) : []);
  // the comment that opened each unresolved thread, when it is yours
  function submitted() {
    if (!isOpen()) return [];
    const first = new Map();
    data().comments.forEach((r) => { if (r.thread && !first.has(r.thread)) first.set(r.thread, r); });
    return Array.from(first.values()).filter((r) => r.mine && !r.pending && !r.resolved);
  }
  const factsOfRow = (row) => (since ? since.comments[String(row.id)] : null);
  const isNewer = (row) => { const f = factsOfRow(row); return !!f && (f.newer_commits > 0 || f.newer_reply === true); };

  R.footer = function (row) {
    const flags = R.flags(), at = held.get(row.node_id);
    const mine = submitted().some((r) => r.node_id === row.node_id);
    return {
      draft: flags.draft && !(at && at.draft) && waiting().some((r) => r.node_id === row.node_id),
      posted: mine, check: mine && flags.check && isNewer(row) && !(at && at.check && at.check.running)
    };
  };
  R.sig = (row) => JSON.stringify([R.footer(row), !!R.box(row.node_id), since && since.head]);

  // the part that goes under the comment, the same element from one drawing of the block to the next
  R.box = function (node) {
    const at = held.get(node);
    const saved = R.flags().check && !!savedAnswer(node);
    if (!at && !saved) return null;
    const have = entry(node);
    const show = shows(have);
    if (!show.draft && !(show.check && (have.check || saved))) return null;
    if (!have.node) make(node);
    fill(node);
    return have.node;
  };
  function make(node) {
    const at = held.get(node);
    at.said = announcer();
    at.body = el('div', {});
    at.node = el('div', { class: 'prr-ai-box' }, at.body, at.said.node);
  }
  function fill(node) {
    const at = held.get(node);
    const show = shows(at);
    const answer = show.check ? (at.check && (at.check.running || at.check.unchanged) ? null : savedAnswer(node)) : null;
    const check = show.check && (at.check || answer) ? Object.assign({ running: false, problem: null }, at.check, { answer }) : null;
    const want = JSON.stringify([show.draft && Object.assign({}, at.draft, { text: at.draft.drawn }), check, R.flags().draft]);
    if (at.want === want) return;
    at.want = want;
    const where = at.node.getRootNode();
    const active = where.activeElement;
    const focused = active && at.body.contains(active) ? [active.closest('[data-kind]').dataset.kind, active.dataset.at] : null;
    const parts = [];
    if (check) parts.push(el('div', { 'data-kind': 'check' }, UI.replyPanel.check(check, { cancel: () => cancelCheck(node) })));
    if (show.draft) parts.push(el('div', { 'data-kind': 'draft' }, UI.replyPanel.draft(Object.assign({ canDraft: R.flags().draft }, at.draft), draftHandlers(node))));
    at.body.replaceChildren(...parts);
    if (focused) {
      const box = at.body.querySelector('[data-kind="' + focused[0] + '"]');
      const next = box && (box.querySelector('[data-at="' + focused[1] + '"]:not(:disabled)') || box.querySelector('textarea, button:not(:disabled)'));
      if (next) next.focus({ preventScroll: true });
    }
  }
  function draw(node) {
    const at = held.get(node);
    if (!at) return;
    if (!at.node) make(node);
    fill(node);
    PRR.block.redraw();
  }
  function focusOn(node, name) {
    const at = held.get(node);
    const target = at && at.body && at.body.querySelector('[data-at="' + name + '"]');
    if (target) target.focus();
  }
  const say = (node, words) => { const at = held.get(node); if (at && at.said) at.said.say(words); };

  // ---- the draft ------------------------------------------------------------------------------------------------------------------

  // `drawn` is the text the box was last built with: typing changes `text` alone, so nothing is rebuilt under the cursor
  const blank = () => ({ text: '', drawn: '', ai: null, running: false, ran: false, job: null, problem: null, sending: false, sent: null, request: null, last: null, token: 0, timer: 0 });
  const setText = (state, text) => { state.text = text; state.drawn = text; };
  const lastOf = (row) => { const last = lastPosted(row); return { id: last.id, body: typeof last.body === 'string' ? last.body : null }; };
  const current = (node, state, token) => held.has(node) && held.get(node).draft === state && state.token === token;

  function keep(node, state) {
    clearTimeout(state.timer);
    state.timer = 0;
    return PRR.block.ask(op().REPLY_DRAFT_SAVE, place({ node_id: node, text: state.text }));
  }

  function draftHandlers(node) {
    const state = held.get(node).draft;
    return {
      text: (value) => {
        state.text = value;
        clearTimeout(state.timer);
        state.timer = setTimeout(() => keep(node, state), SAVE_AFTER_MS);
      },
      again: () => R.draft(node),
      cancel: () => cancelDraft(node),
      dismiss: () => dismiss(node),
      send: (event, button) => send(event, button, node, state)
    };
  }

  function dropJob(job) {
    const shared = Array.from(held.values()).some((at) => at.draft && at.draft.running && at.draft.job === job);
    if (job && !shared) client().cancel(job);
  }
  function cancelDraft(node) {
    const state = held.get(node).draft;
    state.token++;
    state.running = false;
    dropJob(state.job);
    if (!state.text && !state.ai) held.get(node).draft = null;
    draw(node);
    if (held.get(node).draft) focusOn(node, 'text');
  }
  function dismiss(node) {
    const state = held.get(node).draft;
    state.token++;
    clearTimeout(state.timer);
    const sent = !!state.sent;
    held.get(node).draft = null;
    if (state.running) dropJob(state.job);
    if (!sent) PRR.block.ask(op().REPLY_DRAFT_SAVE, place({ node_id: node, text: '' }));
    draw(node);
  }

  async function send(event, button, node, state) {
    if (!event.isTrusted || state.sending || state.sent) return;
    const row = rowOf(node);
    const text = state.text.trim();
    if (!row || !text) return;
    button.disabled = true;
    state.sending = true;
    state.problem = null;
    state.token++;
    if (state.running) { state.running = false; dropJob(state.job); }
    // the same id again only after a press whose outcome is unknown: the helper then looks and does not post
    if (!state.request || state.request.text !== text) state.request = { id: self.crypto.randomUUID(), text };
    const last = state.last || lastOf(row);
    state.drawn = state.text;
    draw(node);
    const fields = place({ comment_id: row.id, last_id: last.id, text, request_id: state.request.id });
    if (last.body !== null) fields.last_body = last.body;
    const reply = await PRR.block.ask(op().REPLY_SEND, fields);
    state.sending = false;
    if (reply.ok && reply.sent) {
      clearTimeout(state.timer);
      state.sent = { message: reply.message, url: /^https:\/\/github\.com\//.test(reply.url) ? reply.url : '' };
      setText(state, '');
      say(node, reply.message || 'Reply sent.');
      draw(node);
      focusOn(node, 'close');
      await PRR.block.refresh();
      return;
    }
    const known = reply.ok && reply.reason !== 'unknown';
    if (known) state.request = null;
    const words = reply.message || (reply.state === 'host-error' ? NO_PRESS : UI.errors.words(reply));
    state.problem = { tone: ['changed', 'pending-review'].includes(reply.reason) ? 'warning' : 'error', text: words };
    if (reply.reason === 'changed') {
      await PRR.block.refresh();
      const now = rowOf(node);
      if (now) state.last = lastOf(now);
    }
    say(node, words);
    draw(node);
    focusOn(node, 'send');
  }

  function failure(reply) {
    if (reply.job_state !== 'failed') return { tone: 'error', text: reply.message || UI.errors.words(reply) };
    const detail = String(reply.detail || '');
    if (reply.code === 'timeout') return { tone: 'error', text: 'The AI took too long.' };
    if (reply.code === 'empty' || reply.code === 'too-long') return { tone: 'error', text: 'The AI\u2019s answer could not be used.' };
    if (/log(ged)? ?in|sign(ed)? ?in|authenticat|credential|api key/i.test(detail)) return { tone: 'error', text: 'The AI is not signed in. Open a terminal and sign in to your AI command.' };
    if (/limit|quota|credit/i.test(detail)) return { tone: 'warning', text: 'Your AI plan has run out for now.' };
    return { tone: 'error', text: 'The AI did not finish.' };
  }

  function begin(node) {
    const at = entry(node);
    const state = at.draft && !at.draft.sent ? at.draft : (at.draft = blank());
    Object.assign(state, { running: true, ran: true, job: null, problem: null, token: state.token + 1 });
    draw(node);
    return state;
  }
  function fail(node, state, problem) {
    state.running = false;
    state.problem = problem;
    say(node, problem.text);
    draw(node);
  }
  function land(node, state, result, facts) {
    state.running = false;
    if (!result.ok) { fail(node, state, { tone: 'error', text: result.reason }); return; }
    const touched = (facts.commits || []).some((c) => c.touches);
    state.ai = { view: result.view, proof: result.proof, unchanged: !touched && !facts.history_changed, why: result.why };
    state.last = { id: facts.last_id, body: facts.thread && facts.thread.length ? facts.thread[facts.thread.length - 1].body : null };
    setText(state, result.reply);
    if (result.reply) keep(node, state);
    say(node, result.reply ? 'Draft reply ready' : result.why);
    draw(node);
  }

  // one call of at most ten; `single` sends the prompt for one comment
  async function run(list, single) {
    const stale = (x) => !current(x.row.node_id, x.state, x.token);
    const got = await PRR.block.ask(op().REPLY_FACTS, place({ comment_ids: list.map((x) => x.row.id) }));
    const facts = {};
    const ready = [];
    list.filter((x) => !stale(x)).forEach((x) => {
      if (!got.ok) { fail(x.row.node_id, x.state, { tone: 'error', text: got.message || UI.errors.words(got) }); return; }
      const f = got.facts[String(x.row.id)];
      if (!f || f.missing) { fail(x.row.node_id, x.state, { tone: 'error', text: (f && f.missing) || 'That comment could not be read.' }); return; }
      facts[String(x.row.id)] = f;
      ready.push(x);
    });
    if (!ready.length) return;
    const input = single ? { kind: 'reply', comment: ready[0].row.node_id, facts: facts[String(ready[0].row.id)] }
      : { kind: 'replies', comment: 'replies:' + ready[0].row.id, list: ready.map((x) => facts[String(x.row.id)]) };
    let reply = await client().start(place(input));
    const gone = () => ready.every(stale);
    if (reply.ok && reply.started !== false) {
      if (gone()) { client().cancel(reply.job); return; }
      ready.forEach((x) => { if (!stale(x)) x.state.job = reply.job; });
      reply = await client().wait(reply.job, { stopped: gone });
    }
    if (!reply) return;
    const live = ready.filter((x) => !stale(x));
    if (reply.job_state !== 'done') { live.forEach((x) => fail(x.row.node_id, x.state, failure(reply))); return; }
    const repo = ctx.owner + '/' + ctx.repo;
    const all = single ? null : self.PRR_REPLIES.replies(reply.answer, facts, { repo }).replies;
    live.forEach((x) => {
      const f = facts[String(x.row.id)];
      land(x.row.node_id, x.state, single ? self.PRR_REPLIES.reply(reply.answer, f, { repo }) : all[String(x.row.id)], f);
    });
  }

  R.draft = async function (node) {
    const at = held.get(node);
    if (at && at.draft && at.draft.running) return;
    const state = begin(node), token = state.token;
    focusOn(node, 'cancel');
    await PRR.block.refresh();
    if (!current(node, state, token)) return;
    const row = waiting().find((r) => r.node_id === node);
    if (!row) { fail(node, state, { tone: 'warning', text: helper() ? 'This comment no longer waits for your reply.' : 'GitHub could not be reached.' }); return; }
    await run([{ row, state, token }], true);
  };

  const undrafted = () => waiting().filter((r) => { const at = held.get(r.node_id); return !(at && at.draft && (at.draft.running || at.draft.text || at.draft.sent)); });
  R.draftAll = async function () {
    await PRR.block.refresh();
    const list = undrafted().map((row) => { const state = begin(row.node_id); return { row, state, token: state.token }; });
    for (let at = 0; at < list.length; at += BATCH) run(list.slice(at, at + BATCH), false);
  };

  // ---- is it addressed ------------------------------------------------------------------------------------------------------------

  function cancelCheck(node) {
    const state = held.get(node).check;
    state.token++;
    if (state.job) client().cancel(state.job);
    held.get(node).check = null;
    draw(node);
  }

  R.check = async function (node) {
    const at = entry(node);
    if (at.check && at.check.running) return;
    const state = (at.check = { running: true, job: null, problem: null, unchanged: false, token: 0 });
    const stale = () => !held.has(node) || held.get(node).check !== state || state.token !== 0;
    const stop = (more) => { Object.assign(state, { running: false }, more); say(node, more.problem ? more.problem.text : 'AI review ready'); draw(node); };
    draw(node);
    focusOn(node, 'cancel');
    const row = rowOf(node);
    if (!row) return;
    const known = factsOfRow(row);
    if (known && known.changed === false) { stop({ unchanged: true }); return; }
    const got = await PRR.block.ask(op().REPLY_FACTS, place({ comment_ids: [row.id] }));
    if (stale()) return;
    const facts = got.ok ? got.facts[String(row.id)] : null;
    if (!facts || facts.missing) { stop({ problem: { tone: 'error', text: (facts && facts.missing) || got.message || UI.errors.words(got) } }); return; }
    if (!facts.history_changed && !(facts.commits || []).some((c) => c.touches)) { stop({ unchanged: true }); return; }
    let reply = await client().start(place({ kind: 'addressed', comment: node, facts }));
    if (reply.ok && reply.started !== false) {
      if (stale()) { client().cancel(reply.job); return; }
      state.job = reply.job;
      reply = await client().wait(reply.job, { stopped: stale });
    }
    if (!reply || stale()) return;
    if (reply.job_state !== 'done') { stop({ problem: failure(reply) }); return; }
    const result = self.PRR_REPLIES.addressed(reply.answer, facts, { head: got.head });
    if (!result.ok) { stop({ problem: { tone: 'error', text: result.reason } }); return; }
    const saved = await PRR.block.save(ctx, { node_id: node }, { ai: { answer: result.answer, why: result.why.slice(0, 300), sha: result.sha } });
    stop(saved ? {} : { problem: { tone: 'error', text: 'The AI answered, but it could not be saved. Try again.' } });
  };
  const toCheck = () => submitted().filter(isNewer);
  R.checkAll = () => toCheck().forEach((row) => R.check(row.node_id));

  // ---- what Actions and the button beside it offer -----------------------------------------------------------------------------------

  R.offers = function () {
    const flags = R.flags();
    const rows = waiting();
    const oldest = rows.slice().sort((a, b) => a.id - b.id)[0];
    const f = oldest && factsOfRow(oldest);
    const reviewed = !!since && !!since.review;
    const moved = reviewed && (since.new_commits > 0 || since.force_pushed === true);
    return {
      drafts: flags.draft ? undrafted().length : 0,
      checks: flags.check ? toCheck().length : 0,
      moved,
      pushedSinceComments: !!f && f.newer_commits > 0,
      newCommits: isOpen() && data().commands === 'ok' && moved && since.since_command ? { count: since.new_commits, forced: since.force_pushed === true } : null
    };
  };

  // ---- points a code review bot keeps inside its summary -----------------------------------------------------------------------------

  const clean = (node) => (node.textContent || '').replace(/\s+/g, ' ').trim();
  function pointsIn(body) {
    const out = [];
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
  function authorOf(body) {
    const card = body.closest('.timeline-comment, .review-comment, .js-comment-container, [id^="pullrequestreview-"], [id^="issuecomment-"]');
    const link = card && card.querySelector('a.author');
    return link ? clean(link) : '';
  }
  function copyPoint(point, author) {
    const own = !!data().viewer && data().viewer === data().author;
    const text = self.PRR_PROMPTS.build(own ? 'address' : 'check', { repo: ctx.owner + '/' + ctx.repo, pr: ctx.pr,
      comments: [{ path: point.path, line: point.line, author, body: [point.title, point.more].filter(Boolean).join('\n\n'), replies: [] }] });
    return navigator.clipboard.writeText(text).then(() => true, () => false);
  }
  function drawPoints() {
    document.querySelectorAll('.js-comment-body').forEach((body) => {
      if (body.nextElementSibling && body.nextElementSibling.hasAttribute('data-prr-points')) return;
      const author = authorOf(body);
      if (!BOT.test(author)) return;
      const list = pointsIn(body);
      if (!list.length) return;
      const host = UI.shadow('div', 'prr-block', UI.replyPanel.points(list, { copy: (point) => copyPoint(point, author) })).host;
      host.dataset.prrPoints = '';
      body.after(host);
    });
  }

  // ---- reading ----------------------------------------------------------------------------------------------------------------------

  async function load(now) {
    const flags = R.flags();
    if (now.state !== 'open' || !(on.draft || flags.check || now.commands === 'ok')) return;
    const ids = submitted().concat(waiting()).map((r) => r.id).slice(0, 100);
    const [drafts, found] = await Promise.all([
      on.draft ? PRR.block.ask(op().REPLY_DRAFTS, place()) : null,
      PRR.block.ask(op().CHANGES_CHECK, place({ comment_ids: ids }))
    ]);
    if (data() !== now) return;
    since = found.ok ? found : null;
    if (drafts && drafts.ok) {
      Object.keys(drafts.drafts).forEach((node) => {
        const row = rowOf(node);
        if (!row || row.pending || row.mine || !row.thread || row.resolved) return;
        const at = entry(node);
        const state = at.draft || (at.draft = blank());
        if (state.running || state.sending || state.sent || state.timer || state.text === drafts.drafts[node].text) return;
        if (state.text && state.ran) return;
        setText(state, String(drafts.drafts[node].text));
        state.last = lastOf(row);
      });
    }
    PRR.block.redraw();
  }

  R.refresh = async function (next) {
    ctx = next;
    let saved = null;
    try { saved = await self.PRR_SETTINGS.read(); } catch (e) { saved = null; }
    if (!saved || ctx !== next) return;
    const before = JSON.stringify([on, available]);
    on = { draft: saved.draft_reply, check: saved.check_ai };
    if (((on.draft && waiting().length) || (on.check && submitted().length)) && Date.now() - askedAt > ASK_AGAIN_MS) {
      askedAt = Date.now();
      try { available = await client().available(); } catch (e) { available = false; }
    }
    if (ctx !== next) return;
    if (PRR.isOff()) return;
    drawPoints();
    if (before !== JSON.stringify([on, available])) { loadedFor = null; PRR.block.redraw(); }
    const now = data();
    if (helper() && loadedFor !== now) { loadedFor = now; await load(now); }
  };
  R.remove = () => document.querySelectorAll('[data-prr-points]').forEach((n) => n.remove());
  R.reset = function () {
    R.remove();
    held.forEach((at) => { if (at.draft) { at.draft.token++; clearTimeout(at.draft.timer); } });
    held.clear();
    since = null; loadedFor = null; ctx = null; askedAt = 0;
  };
})(self.PRR);
