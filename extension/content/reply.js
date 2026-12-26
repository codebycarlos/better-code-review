// Draft reply with AI, the drafts your coding session saved, Check with AI and Review new commits with AI.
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

  let ctx = null, on = { draft: false, check: false, improve: false }, available = { draft: false, check: false, improve: false }, askedAt = 0, loadedFor = null, since = null;
  const held = new Map();          // node id -> { draft, check, node, body, said }

  const op = () => PRR.contract.op;

  // ---- the connected AI's jobs. GitHub is still read and written by the helper.
  const POLL_MS = 500;
  async function message(type, fields) {
    try {
      return (await chrome.runtime.sendMessage(Object.assign({ v: PRR.contract.version, type: 'ai.' + type }, fields))) || { ok: false };
    } catch (e) { return { ok: false }; }
  }
  const client = () => ({
    async available() {
      const reply = await message('hello', {});
      const jobs = reply.ok && reply.ai && reply.ai.state === 'ready' ? reply.ai.jobs : [];
      return { draft: jobs.includes('reply'), check: jobs.includes('check'), improve: jobs.includes('improve') };
    },
    start: (job, comments, head, request) => {
      const pr = { url: 'https://github.com/' + ctx.owner + '/' + ctx.repo + '/pull/' + ctx.pr };
      const sha = head || PRR.anchors.head();
      if (/^[0-9a-f]{40}$/.test(sha)) pr.head_sha = sha;
      return message(job, { input: Object.assign({ pr, comments }, request ? { request: request.slice(0, 2000) } : {}) });
    },
    cancel: (job) => message('cancel', { job }),
    // {results} or {problem}, or null once `stopped()` turns true
    async wait(job, { stopped, onState }) {
      for (;;) {
        if (stopped()) return null;
        const reply = await message('job', { job });
        if (!reply.ok) return { problem: failure(reply) };
        if (reply.state === 'done') return reply.result.ok ? { results: reply.result.output.results } : { problem: failure(reply.result) };
        if (onState) onState(reply.state);
        await new Promise((done) => setTimeout(done, document.hidden ? 5000 : POLL_MS));
      }
    }
  });
  const only = (results, key) => results.find((r) => r.key === key) || { error: 'The AI gave no answer for this comment. Try again.' };
  // a comment as the provider takes it, from what the helper read about its thread
  function commentFrom(key, facts, viewer) {
    const out = { key, id: facts.id, path: facts.path, line: facts.line, diff_hunk: facts.diff_hunk,
      thread: facts.thread.map((c) => ({ author: c.author || 'unknown', mine: !!viewer && c.author === viewer, body: c.body || '' })) };
    if (facts.line) out.start_line = facts.start_line;
    return out;
  }
  const place = (more) => Object.assign({ owner: ctx.owner, repo: ctx.repo, pr: ctx.pr }, more);
  const data = () => PRR.block.state().data;
  const back = (node, name) => { if (PRR.block.focusBack) PRR.block.focusBack(node, name); };
  const rowOf = (node) => (data() ? data().comments.find((r) => r.node_id === node) : null);
  const helper = () => !!data() && !data().partial;
  const isOpen = () => helper() && data().state === 'open';

  R.flags = () => {
    const live = helper() && !PRR.isOff();
    return { draft: live && available.draft && on.draft, check: live && available.check && on.check, improve: live && available.improve && on.improve };
  };

  function entry(node) {
    if (!held.has(node)) held.set(node, { draft: null, check: null, node: null });
    return held.get(node);
  }
  // kept on screen with the setting on, even with no AI command: a session's saved draft still waits
  const shows = (at) => ({ draft: !!at.draft && !at.draft.hidden && on.draft, check: R.flags().check });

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
      draft: flags.draft && !(at && at.draft && !at.draft.hidden) && waiting().some((r) => r.node_id === row.node_id),
      saved: !!(at && at.draft && at.draft.hidden),
      posted: mine, check: mine && flags.check && isNewer(row) && !(at && at.check && at.check.running),
      // a check you closed: it can be read again without another run
      shut: mine && flags.check && dismissed(row.node_id) && !(at && at.check)
    };
  };
  R.sig = (row) => JSON.stringify([R.footer(row), !!R.box(row.node_id), since && since.head]);

  // the part that goes under the comment, the same element from one drawing of the block to the next
  R.box = function (node) {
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
  function make(node) {
    const at = held.get(node);
    at.said = announcer();
    at.body = el('div', {});
    at.node = el('div', { class: 'prr-ai-box' }, at.body, at.said.node);
  }
  function fill(node) {
    const at = held.get(node);
    const show = shows(at);
    const answer = show.check && !dismissed(node) ? (at.check && (at.check.running || at.check.unchanged) ? null : savedAnswer(node)) : null;
    const folded = !!data() && (data().data[node] || {}).status === 'addressed';
    const check = show.check && (at.check || answer) ? Object.assign({ running: false, problem: null }, at.check, { answer, folded }) : null;
    const want = JSON.stringify([show.draft && Object.assign({}, at.draft, { text: at.draft.drawn }), check, R.flags().draft]);
    if (at.want === want) return;
    at.want = want;
    const where = at.node.getRootNode();
    const active = where.activeElement;
    const focused = active && at.body.contains(active) ? [active.closest('[data-kind]').dataset.kind, active.dataset.at] : null;
    const parts = [];
    if (check) parts.push(el('div', { 'data-kind': 'check' }, UI.replyPanel.check(check, { cancel: () => cancelCheck(node), dismiss: () => dismissCheck(node), again: () => R.check(node) })));
    if (show.draft) parts.push(el('div', { 'data-kind': 'draft' }, UI.replyPanel.draft(Object.assign({ canDraft: R.flags().draft, canImprove: R.flags().improve }, at.draft), draftHandlers(node))));
    const fresh = parts.find((part) => part.dataset.kind === 'draft');
    if (fresh) UI.aiPanel.keep(at.body, fresh, at.draft, (was, now) => was.prrBuilt !== now.value);
    at.body.replaceChildren(...parts);
    if (fresh) {
      const field = fresh.querySelector('textarea');
      const button = fresh.querySelector('[data-at="send"]');
      if (field && button) button.disabled = !!at.draft.sending || !field.value.trim();
    }
    if (focused) {
      const box = at.body.querySelector('[data-kind="' + focused[0] + '"]');
      const next = box && (box.querySelector('[data-at="' + focused[1] + '"]:not(:disabled)') || box.querySelector('textarea, button:not(:disabled):not([data-at="close"])'));
      if (next) next.focus({ preventScroll: true });
    }
  }
  function draw(node) {
    const at = held.get(node);
    if (!at) return;
    if (!at.node) make(node);
    fill(node);
    PRR.block.redraw();
    tellDrafts();
  }
  function focusOn(node, name) {
    const at = held.get(node);
    const target = at && at.body && at.body.querySelector('[data-at="' + name + '"]');
    if (target) target.focus();
  }
  const say = (node, words) => { const at = held.get(node); if (at && at.said) at.said.say(words); };

  // ---- the draft ------------------------------------------------------------------------------------------------------------------

  // `drawn` is the text the box was last built with: typing changes `text` alone, so nothing is rebuilt under the cursor
  const blank = () => ({ text: '', drawn: '', ai: null, running: false, improving: false, undo: null, ran: false, job: null, problem: null, edited: false, sending: false, sent: null, request: null, last: null, wrote: null, token: 0, timer: 0, hidden: false, deleted: null });
  const setText = (state, text) => { state.text = text; state.drawn = text; };
  const lastOf = (row) => { const last = lastPosted(row); return { id: last.id, body: typeof last.body === 'string' ? last.body : null }; };
  const current = (node, state, token) => held.has(node) && held.get(node).draft === state && state.token === token;

  async function keep(node, state) {
    clearTimeout(state.timer);
    state.timer = 0;
    const reply = await PRR.block.ask(op().REPLY_DRAFT_SAVE, place({ node_id: node, text: state.text }));
    if (!held.has(node) || held.get(node).draft !== state || state.sent) return;
    if (reply.ok) {
      if (!state.problem || !state.problem.unsaved) return;
      state.problem = null;
    } else {
      state.problem = { tone: 'error', unsaved: true, text: 'Your draft was not saved. Copy it before you reload. ' + UI.errors.words(reply) };
    }
    draw(node);
  }

  function draftHandlers(node) {
    const state = held.get(node).draft;
    return {
      text: (value) => {
        state.text = value;
        state.edited = true;
        if (state.undo !== null) { state.undo = null; draw(node); }
        clearTimeout(state.timer);
        state.timer = setTimeout(() => keep(node, state), SAVE_AFTER_MS);
      },
      again: () => generate(node),
      remove: () => remove(node),
      restore: () => restore(node),
      improve: () => improve(node),
      undo: () => undo(node),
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
    state.improving = false;
    dropJob(state.job);
    draw(node);
    focusOn(node, 'text');
  }
  // X hides the box and keeps the words; only Delete draft removes them
  function dismiss(node) {
    const state = held.get(node).draft;
    state.token++;
    if (state.running) { state.running = false; state.improving = false; dropJob(state.job); }
    if (state.sent || state.deleted || (!state.text && !state.ai)) {
      clearTimeout(state.timer);
      held.get(node).draft = null;
    } else {
      state.hidden = true;
      if (state.timer) keep(node, state);
    }
    draw(node);
    back(node, 'draft');
  }
  function remove(node) {
    const state = held.get(node).draft;
    state.deleted = { text: state.text, ai: state.ai, wrote: state.wrote };
    Object.assign(state, { ai: null, wrote: null, undo: null, problem: null, edited: true });
    setText(state, '');
    keep(node, state);
    say(node, 'Draft deleted');
    draw(node);
    focusOn(node, 'restore');
  }
  function restore(node) {
    const state = held.get(node).draft;
    const { text, ai, wrote } = state.deleted;
    Object.assign(state, { ai, wrote, deleted: null });
    setText(state, text);
    keep(node, state);
    draw(node);
    focusOn(node, 'text');
  }
  // whether the keyboard is in this comment's box, so that an answer arriving does not take it from elsewhere
  const inside = (node) => {
    const at = held.get(node);
    return !!(at && at.node && at.node.contains(at.node.getRootNode().activeElement));
  };

  // rewrites what is in the box; Undo puts your words back
  async function improve(node) {
    const state = held.get(node).draft;
    const before = state.text;
    if (state.running || state.sending || !before.trim()) return;
    const token = ++state.token;
    const stale = () => !current(node, state, token);
    Object.assign(state, { action: 'improve', running: true, improving: true, job: null, problem: null, undo: null, drawn: before });
    draw(node);
    focusOn(node, 'cancel');
    say(node, 'AI is writing a suggestion');
    // the thread and the code go with your words, so that the AI knows what they are about
    const row = rowOf(node);
    const facted = row ? await PRR.block.ask(op().REPLY_FACTS, place({ comment_ids: [row.id] })) : { ok: false };
    if (stale()) return;
    const facts = facted.ok ? facted.facts[String(row.id)] : null;
    if (!facts || facts.missing) {
      state.improving = false;
      fail(node, state, { tone: 'error', text: (facts && facts.missing) || (row ? facted.message || UI.errors.words(facted) : 'That comment could not be read.') });
      return;
    }
    const comment = commentFrom(node, facts, facted.viewer);
    comment.thread.push({ author: facted.viewer || 'me', mine: true, body: before });
    const sent = await client().start('improve', [comment], facted.head);
    let got = sent.ok ? null : { problem: failure(sent) };
    if (sent.ok) {
      if (stale()) { client().cancel(sent.job); return; }
      state.job = sent.job;
      got = await client().wait(sent.job, { stopped: stale });
    }
    if (!got || stale()) return;
    Object.assign(state, { running: false, improving: false });
    if (got.problem) { fail(node, state, got.problem); return; }
    const answer = only(got.results, node);
    const result = answer.error ? { ok: false } : self.PRR_ANSWERS.improve(JSON.stringify({ comment: answer.text }), before);
    if (!result.ok) { fail(node, state, { tone: 'error', text: 'The AI\u2019s answer could not be used. Your text is unchanged.' }); return; }
    state.undo = before;
    setText(state, result.comment);
    keep(node, state);
    say(node, 'AI suggestion ready');
    const mine = inside(node);
    draw(node);
    if (mine) focusOn(node, 'text');
  }
  function undo(node) {
    const state = held.get(node).draft;
    setText(state, state.undo);
    state.undo = null;
    keep(node, state);
    draw(node);
    focusOn(node, 'text');
  }

  async function send(event, button, node, state) {
    if (!event.isTrusted || state.sending || state.sent) return;
    const row = rowOf(node);
    // what is sent is what the box shows
    state.text = button.closest('[data-kind="draft"]').querySelector('textarea').value;
    const text = state.text.trim();
    if (!row || !text) return;
    button.disabled = true;
    state.sending = true;
    state.problem = null;
    state.token++;
    if (state.running) { state.running = false; state.improving = false; dropJob(state.job); }
    state.undo = null;
    // the same id again only after a press whose outcome is unknown: the helper then looks and does not post
    if (!state.request || state.request.text !== text) state.request = { id: self.crypto.randomUUID(), text };
    const last = state.last || lastOf(row);
    state.drawn = state.text;
    draw(node);
    const fields = place({ comment_id: row.id, last_id: last.id, text, request_id: state.request.id });
    if (last.body !== null) fields.last_body = last.body;
    const reply = await PRR.block.ask(op().REPLY_SEND, fields);
    state.sending = false;
    const mine = inside(node);
    if (reply.ok && reply.sent) {
      clearTimeout(state.timer);
      state.sent = { message: reply.message, url: /^https:\/\/github\.com\//.test(reply.url) ? reply.url : '' };
      setText(state, '');
      say(node, reply.message || 'Reply sent.');
      draw(node);
      if (mine) focusOn(node, 'close');
      await PRR.block.refresh();
      return;
    }
    const known = reply.ok && reply.reason !== 'unknown';
    if (known) state.request = null;
    const words = reply.message || (reply.state === 'host-error' ? NO_PRESS : UI.errors.words(reply));
    state.problem = { tone: ['changed', 'pending-review'].includes(reply.reason) ? 'warning' : 'error', text: words, changed: reply.reason === 'changed' };
    // it may be on GitHub already: the next press sends the same id, so the helper looks first
    if (reply.reason === 'unknown' || reply.state === 'host-error') {
      Object.assign(state.problem, { unconfirmed: true, url: location.pathname.replace(/\/(files|changes|commits)(\/.*)?$/, '') + '#discussion_r' + row.id });
    }
    if (reply.reason === 'changed') {
      await PRR.block.refresh();
      const now = rowOf(node);
      if (now) {
        state.last = lastOf(now);
        const newest = lastPosted(now);
        if (newest.id !== last.id && !newest.mine && newest.author) state.problem.text = newest.author + ' replied after this draft.';
      }
    }
    draw(node);
    if (mine) focusOn(node, 'send');
  }

  function failure(reply) {
    if (reply.state === 'timeout') return { tone: 'error', text: 'The AI took too long. Try again.' };
    const detail = String(reply.detail || '');
    return { tone: 'error', text: detail || UI.errors.words(reply) };
  }

  function begin(node) {
    const at = entry(node);
    const state = at.draft && !at.draft.sent ? at.draft : (at.draft = blank());
    Object.assign(state, { action: 'draft', running: true, improving: false, ran: true, job: null, problem: null, hidden: false, deleted: null, token: state.token + 1 });
    draw(node);
    say(node, 'AI is drafting a reply');
    return state;
  }
  function fail(node, state, problem) {
    state.running = false;
    state.problem = Object.assign({ retry: state.action }, problem);
    draw(node);
  }
  function land(node, state, result, facts) {
    state.running = false;
    if (!result.ok) { fail(node, state, { tone: 'error', text: result.reason }); return; }
    const touched = (facts.commits || []).some((c) => c.touches);
    state.ai = { view: result.view, proof: result.proof, unchanged: !touched && !facts.history_changed, why: result.why, note: result.note };
    state.last = { id: facts.last_id, body: facts.thread && facts.thread.length ? facts.thread[facts.thread.length - 1].body : null };
    if (result.reply) {
      // an Undo still offered means the box was not typed in since, so it still leads to the person's words
      if (state.undo === null && state.text.trim() && state.text !== result.reply) state.undo = state.text;
      // the box is brought up to what was typed first, or an answer like the last one would not replace it
      state.drawn = state.text;
      draw(node);
      setText(state, result.reply);
      state.wrote = result.reply;
      keep(node, state);
    }
    say(node, result.reply ? 'Draft reply ready' : result.why);
    draw(node);
  }

  // the provider's answer for one comment, held to the same checks as before: no claim of a change without a commit that shows it
  function drafted(answer, facts) {
    if (answer.error) return { ok: false, reason: answer.error };
    const proof = answer.proof || [];
    // proof is only sent to show a change, and the provider leaves naming the commit to us
    const value = { view: answer.view || '', state: proof.length ? 'changed' : 'answered', reply: answer.text, proof, note: answer.note || '' };
    return self.PRR_REPLIES.reply(JSON.stringify(value), facts, { repo: ctx.owner + '/' + ctx.repo });
  }

  // one job of at most ten comments
  async function run(list) {
    const stale = (x) => !current(x.row.node_id, x.state, x.token);
    const got = await PRR.block.ask(op().REPLY_FACTS, place({ comment_ids: list.map((x) => x.row.id) }));
    const ready = [];
    list.filter((x) => !stale(x)).forEach((x) => {
      if (!got.ok) { fail(x.row.node_id, x.state, { tone: 'error', text: got.message || UI.errors.words(got) }); return; }
      const f = got.facts[String(x.row.id)];
      if (!f || f.missing) { fail(x.row.node_id, x.state, { tone: 'error', text: (f && f.missing) || 'That comment could not be read.' }); return; }
      ready.push(Object.assign(x, { facts: f }));
    });
    if (!ready.length) return;
    // words in the box that the AI did not write are your notes for it
    const only1 = list.length === 1 ? ready[0].state : null;
    const notes = only1 && only1.text.trim() && only1.text !== only1.wrote ? only1.text.trim() : '';
    if (notes) ready[0].facts.notes = notes;
    const gone = () => ready.every(stale);
    const sent = await client().start('reply', ready.map((x) => commentFrom(x.row.node_id, x.facts, got.viewer)), got.head, notes);
    let answer = sent.ok ? null : { problem: failure(sent) };
    if (sent.ok) {
      if (gone()) { client().cancel(sent.job); return; }
      ready.forEach((x) => { if (!stale(x)) Object.assign(x.state, { job: sent.job, jobState: sent.state }); });
      answer = await client().wait(sent.job, { stopped: gone, onState: (now) => ready.forEach((x) => { x.state.jobState = now; }) });
    }
    if (!answer) return;
    ready.filter((x) => !stale(x)).forEach((x) => {
      if (answer.problem) fail(x.row.node_id, x.state, answer.problem);
      else land(x.row.node_id, x.state, drafted(only(answer.results, x.row.node_id), x.facts), x.facts);
    });
  }

  // opens the box, so that notes can be written first
  R.draft = function (node) {
    const at = entry(node), row = rowOf(node);
    const state = at.draft && !at.draft.sent ? at.draft : (at.draft = blank());
    Object.assign(state, { hidden: false, deleted: null });
    if (row && !state.last) state.last = lastOf(row);
    draw(node);
    focusOn(node, 'text');
  };

  async function generate(node) {
    const at = held.get(node);
    if (at && at.draft && at.draft.running) return;
    const state = begin(node), token = state.token;
    focusOn(node, 'cancel');
    await PRR.block.refresh();
    if (!current(node, state, token)) return;
    const row = waiting().find((r) => r.node_id === node);
    if (!row) { fail(node, state, { tone: 'warning', text: helper() ? 'This comment no longer waits for your reply.' : 'GitHub could not be reached.' }); return; }
    await run([{ row, state, token }]);
  }

  const undrafted = () => waiting().filter((r) => { const at = held.get(r.node_id); return !(at && at.draft && (at.draft.running || at.draft.text || at.draft.sent)); });
  R.draftAll = async function () {
    await PRR.block.refresh();
    const list = undrafted().map((row) => { const state = begin(row.node_id); state.bulk = true; return { row, state, token: state.token }; });
    tellDrafts();
    for (let at = 0; at < list.length; at += BATCH) run(list.slice(at, at + BATCH));
  };

  // ---- is it addressed ------------------------------------------------------------------------------------------------------------

  // the check results you closed, by the commit each was about
  const HIDDEN_KEY = 'prr.checksClosed';
  let closedChecks = {};
  const closedName = (node) => ctx.owner + '/' + ctx.repo + '#' + ctx.pr + ':' + node;
  const dismissed = (node) => { const a = savedAnswer(node); return !!a && !!ctx && closedChecks[closedName(node)] === a.sha; };
  function remember(node, sha) {
    if (sha) closedChecks[closedName(node)] = sha;
    else if (closedChecks[closedName(node)]) delete closedChecks[closedName(node)];
    else return;
    closedChecks = Object.fromEntries(Object.entries(closedChecks).slice(-500));
    chrome.storage.local.set({ [HIDDEN_KEY]: closedChecks });
  }
  function dismissCheck(node) {
    const a = savedAnswer(node);
    if (a) remember(node, a.sha);
    held.get(node).check = null;
    draw(node);
    back(node, 'check');
  }

  R.reopenCheck = function (node) {
    remember(node, null);
    entry(node);
    draw(node);
    focusOn(node, 'close');
  };

  function cancelCheck(node) {
    const state = held.get(node).check;
    state.token++;
    if (state.job) client().cancel(state.job);
    held.get(node).check = null;
    draw(node);
    back(node, 'check');
  }

  const checked = new Map();       // node id -> the last reply in its thread when it was last checked

  // `bulk`, from "check all": {facts(), queue(task)}. Answers 'answered', 'failed' or nothing.
  R.check = async function (node, bulk) {
    const at = entry(node);
    if (at.check && at.check.running) return;
    remember(node, null);
    const state = (at.check = { running: true, job: null, jobState: null, problem: null, unchanged: false, token: 0 });
    const stale = () => !held.has(node) || held.get(node).check !== state || state.token !== 0;
    let ended;
    const inCheck = () => { const box = at.body.querySelector('[data-kind="check"]'); return !!box && box.contains(at.node.getRootNode().activeElement); };
    const stop = (more) => { const held = !!at.node && inCheck(); Object.assign(state, { running: false }, more); ended = more.problem ? 'failed' : 'answered'; if (!more.problem) say(node, 'AI check ready'); draw(node); if (held && !inCheck()) back(node, 'check'); };
    draw(node);
    say(node, 'AI is checking what changed');
    if (!bulk) focusOn(node, 'cancel');
    const row = rowOf(node);
    if (!row) return;
    const last = lastPosted(row).id;
    const known = factsOfRow(row);
    if (known && known.changed === false) { stop({ unchanged: true }); return ended; }
    let got = bulk ? await bulk.facts() : null;
    // a group too large to read in one go is asked for one at a time
    const whole = got && got.ok && got.facts[String(row.id)];
    if (!got || (whole && /too much to read/i.test(whole.missing || ''))) got = await PRR.block.ask(op().REPLY_FACTS, place({ comment_ids: [row.id] }));
    if (stale()) return;
    const facts = got.ok ? got.facts[String(row.id)] : null;
    if (!facts || facts.missing) { stop({ problem: { tone: 'error', text: (facts && facts.missing) || got.message || UI.errors.words(got) } }); return ended; }
    if (!facts.history_changed && !(facts.commits || []).some((c) => c.touches)) { stop({ unchanged: true }); return ended; }
    const job = async () => {
      if (stale()) return null;
      const sent = await client().start('check', [commentFrom(node, facts, got.viewer)], got.head);
      if (!sent.ok) return { problem: failure(sent) };
      if (stale()) { client().cancel(sent.job); return null; }
      state.job = sent.job;
      state.jobState = sent.state;
      return client().wait(sent.job, { stopped: stale, onState: (now) => { state.jobState = now; } });
    };
    const reply = await (bulk ? bulk.queue(job) : job());
    if (!reply || stale()) return;
    if (reply.problem) { stop({ problem: reply.problem }); return ended; }
    const answer = only(reply.results, node);
    if (answer.error) { stop({ problem: { tone: 'error', text: answer.error } }); return ended; }
    const quote = (answer.proof || []).map((p) => p.quote).find(Boolean) || '';
    const result = self.PRR_REPLIES.addressed(JSON.stringify({ answer: answer.answer, why: answer.text, quote }), facts, { head: got.head });
    if (!result.ok) { stop({ problem: { tone: 'error', text: result.reason } }); return ended; }
    const saved = await PRR.block.save(ctx, { node_id: node }, { ai: { answer: result.answer, why: result.why.slice(0, 300), sha: result.sha } });
    if (saved) checked.set(node, last);
    stop(saved ? {} : { problem: { tone: 'error', text: 'The AI answered, but it could not be saved. Try again.' } });
    return ended;
  };

  // nothing to pay for: marked Addressed, or already answered for these commits and these replies
  function settled(row) {
    const saved = data().data[row.node_id] || {};
    if (saved.status === 'addressed') return true;
    if (!saved.ai || !since || saved.ai.sha !== since.head) return false;
    return !factsOfRow(row).newer_reply || checked.get(row.node_id) === lastPosted(row).id;
  }
  const toCheck = () => submitted().filter((row) => isNewer(row) && !settled(row));

  R.checkAll = async function () {
    const rows = toCheck().filter((row) => { const at = held.get(row.node_id); return !(at && at.check && at.check.running); });
    if (elsewhere) elsewhere.remove();
    const groups = new Map();
    const need = rows.filter((row) => factsOfRow(row).changed !== false);
    for (let at = 0; at < need.length; at += BATCH) {
      const list = need.slice(at, at + BATCH);
      let read = null;
      const facts = () => (read = read || PRR.block.ask(op().REPLY_FACTS, place({ comment_ids: list.map((r) => r.id) })));
      list.forEach((r) => groups.set(r.node_id, facts));
    }
    const here = ctx;
    const ended = await Promise.all(rows.map((row) => R.check(row.node_id, { facts: groups.get(row.node_id), queue: self.PRR_AI.bulk })));
    if (ctx && here && ctx.pr === here.pr && ctx.repo === here.repo) tellElsewhere(rows, ended);
  };

  // answers on comments GitHub has not drawn here would otherwise show nowhere
  let elsewhere = null;
  function tellElsewhere(rows, ended) {
    const drawn = PRR.block.onPage();
    const hidden = (row) => !drawn.some((p) => p.nodeId === row.node_id || p.id === String(row.id));
    const count = (kind) => rows.filter((row, i) => ended[i] === kind && hidden(row)).length;
    const answers = count('answered'), failed = count('failed');
    const slot = PRR.anchors.header.actions();
    if ((!answers && !failed) || !slot) return;
    const words = [answers ? UI.kit.plural(answers, 'answer is', 'answers are') : '', failed ? UI.kit.plural(failed, 'check that failed is', 'checks that failed are') : '']
      .filter(Boolean).join(' and ');
    const link = el('a', { href: 'https://github.com/' + ctx.owner + '/' + ctx.repo + '/pull/' + ctx.pr }, 'See Conversation');
    elsewhere = UI.shadow('div', 'prr-page-actions', el('p', { role: 'status' }, words + ' on comments not shown here. ', link)).host;
    elsewhere.dataset.prrElsewhere = '';
    slot.parent.insertBefore(elsewhere, slot.before);
  }

  // how the drafts on your own pull request stand, in the page's message area
  let told = '', toldBox = null;
  function draftWords() {
    const now = data();
    if (!now || !now.viewer || now.viewer !== now.author) return '';
    const drafts = waiting().map((r) => held.get(r.node_id)).filter((at) => at && at.draft && !at.draft.hidden && on.draft).map((at) => at.draft);
    const running = drafts.filter((d) => d.running && d.bulk).length;
    if (running) return 'Drafting ' + UI.kit.plural(running, 'reply', 'replies');
    const ready = drafts.filter((d) => !d.running && !d.sent && d.text.trim()).length;
    if (!ready) return '';
    return ready === 1 ? '1 draft reply to check. It is not sent until you press Reply.' : ready + ' draft replies to check. None are sent until you press Reply.';
  }
  // said only when it changes: a redraw neither brings back a dismissed message nor covers a newer one
  function tellDrafts() {
    const words = ctx && !PRR.isOff() ? draftWords() : '';
    const key = words && ctx.owner + '/' + ctx.repo + '#' + ctx.pr + ' ' + words;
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
    const { viewer, author: opener } = data();
    const text = self.PRR_PROMPTS.build('address', { repo: ctx.owner + '/' + ctx.repo, pr: ctx.pr, own: viewer && opener ? viewer === opener : null,
      comments: [{ path: point.path, line: point.line, author, mine: false, body: [point.title, point.more].filter(Boolean).join('\n\n'), replies: [] }] });
    return navigator.clipboard.writeText(text).then(() => true, () => false);
  }
  function drawPoints() {
    document.querySelectorAll('.js-comment-body').forEach((body) => {
      const at = (body.tagName === 'TD' && body.closest('table')) || body;
      if (at.parentElement.querySelector(':scope > [data-prr-points]')) return;
      const author = authorOf(body);
      if (!BOT.test(author)) return;
      const list = pointsIn(body);
      if (!list.length) return;
      const host = UI.shadow('div', 'prr-block', UI.replyPanel.points(list, { copy: (point) => copyPoint(point, author) })).host;
      host.dataset.prrPoints = '';
      at.after(host);
    });
  }

  async function move(from, to, text) {
    const saved = await PRR.block.ask(op().REPLY_DRAFT_SAVE, place({ node_id: to, text }));
    if (saved.ok) await PRR.block.ask(op().REPLY_DRAFT_SAVE, place({ node_id: from, text: '' }));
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
      Object.keys(drafts.drafts).forEach((from) => {
        let node = from, row = rowOf(node);
        // saved under another comment of the thread, as a coding session does: it belongs to the one that waits
        const to = row && waiting().find((r) => r.thread === row.thread);
        if (to && to.node_id !== from && !drafts.drafts[to.node_id]) {
          node = to.node_id;
          row = to;
          move(from, node, String(drafts.drafts[from].text));
        }
        if (!row || row.pending || row.mine || !row.thread || row.resolved) return;
        const at = entry(node);
        const state = at.draft || (at.draft = blank());
        if (state.running || state.sending || state.sent || state.edited || state.text === drafts.drafts[from].text) return;
        if (state.text && state.ran) return;
        setText(state, String(drafts.drafts[from].text));
        state.last = lastOf(row);
      });
    }
    PRR.block.redraw();
    tellDrafts();
  }

  R.refresh = async function (next) {
    ctx = next;
    try { closedChecks = (await chrome.storage.local.get(HIDDEN_KEY))[HIDDEN_KEY] || {}; } catch (e) { /* shown again */ }
    let saved = null;
    try { saved = await self.PRR_SETTINGS.read(); } catch (e) { saved = null; }
    if (!saved || ctx !== next) return;
    const before = JSON.stringify([on, available]);
    on = { draft: saved.draft_reply, check: saved.check_ai, improve: saved.improve };
    if (((on.draft && waiting().length) || (on.check && submitted().length)) && Date.now() - askedAt > ASK_AGAIN_MS) {
      askedAt = Date.now();
      available = await client().available();
    }
    if (ctx !== next) return;
    if (PRR.isOff()) return;
    drawPoints();
    tellDrafts();
    if (before !== JSON.stringify([on, available])) { loadedFor = null; PRR.block.redraw(); }
    const now = data();
    if (helper() && loadedFor !== now) { loadedFor = now; await load(now); }
  };
  R.remove = () => (told = '', toldBox && PRR.pageActions && PRR.pageActions.unsay(toldBox), document.querySelectorAll('[data-prr-points], [data-prr-elsewhere]').forEach((n) => n.remove()));
  R.reset = function () {
    R.remove();
    const off = PRR.flag && PRR.flag.on === false;
    const drop = new Set();
    held.forEach((at, node) => {
      if (at.draft) {
        if (at.draft.timer && !at.draft.sent) keep(node, at.draft);
        at.draft.token++;
        clearTimeout(at.draft.timer);
        if (off && at.draft.running && at.draft.jobState === 'waiting') drop.add(at.draft.job);
      }
      // a waiting check is paid for and then seen by nobody, so leaving the page drops it too
      const check = at.check;
      if (check && check.running) { check.token++; if (check.jobState === 'waiting') drop.add(check.job); }
    });
    drop.forEach((job) => client().cancel(job));
    held.clear();
    checked.clear();
    since = null; loadedFor = null; ctx = null; askedAt = 0;
  };
})(self.PRR);
