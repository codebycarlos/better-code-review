// The page-level parts: Actions, Copy prompt for every waiting comment, the progress strip and Next comment.
// The one write to GitHub here is Delete all AI comments, which the helper carries out on your own pending comments only.
(function (PRR) {
  'use strict';
  if (PRR.pageActions) return;
  const A = PRR.anchors, H = A.header, UI = self.PRRUI;
  const { el } = UI.kit;
  const P = (PRR.pageActions = {});
  let bar = null, actionsButton = null, strip = null, signature = '', stripSignature = '', at = '';
  const said = el('div', { class: 'prr-page-said' });

  const say = (tone, text, action) => said.replaceChildren(UI.notice.build({ tone, text, action }).root);
  const fields = (ctx, more) => Object.assign({ owner: ctx.owner, repo: ctx.repo, pr: ctx.pr }, more);
  const comments = (n) => UI.kit.plural(n, 'comment', 'comments');

  async function deleteAll(ctx) {
    const counted = await PRR.block.ask(PRR.contract.op.DELETE_AI, fields(ctx));
    if (!counted.ok) { say('danger', UI.errors.words(counted)); return; }
    const n = counted.ids.length;
    if (!n) { say('muted', 'There are no AI comments to delete.'); return; }
    const kept = counted.kept ? 'Comments you wrote or edited stay. ' + counted.kept + ' AI ' + (counted.kept === 1 ? 'comment stays' : 'comments stay') + ' because you edited ' + (counted.kept === 1 ? 'it.' : 'them.') : 'Comments you wrote or edited stay.';
    const pressed = await UI.confirm.ask({ title: 'Delete ' + n + ' AI ' + (n === 1 ? 'comment' : 'comments') + '?', lines: [kept, 'You cannot undo this.'], confirmLabel: 'Delete ' + comments(n), danger: true, run: () => remove(ctx, counted.ids) });
    if (pressed) focusAfter();
  }
  // the dialog's opener was redrawn with the bar
  function focusAfter() {
    if (actionsButton && actionsButton.isConnected) { actionsButton.focus(); return; }
    said.setAttribute('tabindex', '-1');
    said.focus();
  }
  async function remove(ctx, ids) {
    const done = await PRR.block.ask(PRR.contract.op.DELETE_AI, fields(ctx, { ids }));
    if (!done.ok) { say('danger', UI.errors.words(done)); return; }
    await PRR.block.refresh();
    if (done.failed.length) say('danger', done.deleted + ' deleted. ' + done.failed.length + ' could not be deleted.', { label: 'Try again', onSelect: () => remove(ctx, done.failed) });
    else say('success', done.deleted + ' deleted. Reload the page to see it on GitHub.');
  }
  async function runReview(ctx, more, note) {
    if (!more) {
      const { data, reviewed } = PRR.block.state();
      const input = { info: { state: data.state, own: data.viewer === data.author } };
      const view = { key: reviewed && !(PRR.reply && PRR.reply.offers().moved) ? 'reviewed' : '' };
      if (!(await UI.confirm.ask({ title: 'Start an AI review of this pull request?', lines: UI.reviewerState.confirmLines(input, view), confirmLabel: 'Review', opener: actionsButton }))) return;
    }
    const reply = await PRR.block.ask(PRR.contract.op.START_REVIEW, fields(ctx, more));
    if (!reply.ok) say('danger', UI.errors.words(reply));
    else if (reply.started) say('success', 'AI review started.' + (note ? ' ' + note : '') + (ctx.onFiles ? ' Follow it under Reviewers on the Conversation tab. Reload when it ends to see the comments.' : ''));
    else say('danger', (['prompt', 'no-clone', 'moved'].includes(reply.reason) && reply.message ? PRR.clean(reply.message, 300) : (UI.reviewerRefused || {})[reply.reason]) ?? 'The AI review did not start.');
  }

  const pendingRows = (data) => data.comments.filter((r) => r.pending && r.mine);
  const elementOf = (row) => PRR.block.onPage().find((p) => p.nodeId === row.node_id || p.id === String(row.id));
  // Next goes to the next comment with no status in page order, and wraps. With every one marked, to the next marked Improve.
  function ordered(data) {
    const files = H.files();
    const where = (r) => { const file = H.file(r.path); return file ? files.indexOf(file) : files.length; };
    return pendingRows(data).map((r) => ({ r, file: where(r) })).sort((a, b) => a.file - b.file || String(a.r.path).localeCompare(String(b.r.path)) || (a.r.line || 0) - (b.r.line || 0)).map((x) => x.r);
  }
  async function next() {
    const ctx = PRR.block.ctx();
    const data = PRR.block.state().data;
    const list = ordered(data);
    const status = (r) => (data.data[r.node_id] || {}).status;
    const from = list.findIndex((r) => r.node_id === at);
    const after = list.slice(from + 1).concat(list.slice(0, from + 1));
    const row = after.find((r) => !status(r)) || after.find((r) => status(r) === 'improve') || after[0];
    if (!row) return;
    at = row.node_id;
    let found = elementOf(row);
    if (!found || !found.container.getClientRects().length) {
      const file = H.file(row.path);
      const toggle = file && H.expander(file);
      if (toggle) toggle.click();
      else if (file) file.scrollIntoView();
      for (let i = 0; i < 20 && !(found && found.container.getClientRects().length); i++) { await new Promise((r) => setTimeout(r, 100)); found = elementOf(row); }
    }
    if (!found) {
      const hash = '#' + (row.thread ? 'discussion_r' : 'issuecomment-') + row.id;
      say('muted', 'This comment is on an older version of the code.', { label: 'See it on Conversation', onSelect: () => location.assign('/' + ctx.owner + '/' + ctx.repo + '/pull/' + ctx.pr + hash) });
      return;
    }
    found.container.setAttribute('tabindex', '-1');
    found.container.scrollIntoView({ block: 'center' });
    found.container.focus({ preventScroll: true });
  }

  function drawBar(ctx, data) {
    const slot = H.actions();
    if (!slot) { if (bar) bar.remove(); bar = null; P.problem = 'no place for the Actions button'; return; }
    P.problem = '';
    const aiPending = pendingRows(data).filter((r) => r.ai).length;
    const mine = data.viewer === data.author && data.state === 'open';
    const mineToAnswer = mine ? PRR.block.waiting(data).length : 0;
    const toAddress = mine ? PRR.block.toAddress(data).length : 0;
    const reviewed = PRR.block.state().reviewed;
    // null: Improve with AI is off or there is no comment of yours to improve
    const improve = PRR.ai && PRR.ai.flags().improve && pendingRows(data).length ? PRR.ai.marked() : null;
    const colleague = !!data.viewer && data.viewer !== data.author && data.state === 'open';
    const offers = PRR.reply ? PRR.reply.offers() : {};
    const want = JSON.stringify([aiPending, mineToAnswer, toAddress, reviewed, data.commands, improve, colleague, offers]);
    if (bar && bar.isConnected && signature === want && bar.parentNode === slot.parent) return;
    if (bar) bar.remove();
    const copy = UI.copyPrompt.forAll({ waiting: mineToAnswer, address: toAddress }, { copy: (kind) => PRR.block.copy(ctx, kind, kind === 'address' ? PRR.block.toAddress : PRR.block.waiting) });
    const canRun = data.commands === 'ok';
    const improveAll = () => PRR.ai.improveAll();
    const { drafts, checks, newCommits } = offers;
    const reviewNew = () => runReview(ctx, { since_review: true }, newCommits.forced ? UI.prActions.FORCED : '');
    const actions = aiPending || canRun || improve != null || drafts || checks ? UI.prActions.build({ aiPending, reviewed, improve, drafts, checks, newCommits, canRun },
      { deleteAll: () => deleteAll(ctx), runReview: () => runReview(ctx), improve: improveAll, draftAll: () => PRR.reply.draftAll(), checkAll: () => PRR.reply.checkAll(), reviewNew }) : null;
    // one more button beside Actions: the first that fits
    const open = data.state === 'open', own = data.viewer === data.author;
    let next = null;
    if (open && own && drafts && offers.pushedSinceComments) next = [UI.prActions.draftWords(drafts), () => PRR.reply.draftAll(), 'prr-draft-all'];
    else if (colleague && improve) next = [UI.prActions.improveWords(improve), improveAll, 'prr-improve-all'];
    else if (colleague && offers.moved && checks) next = [UI.prActions.CHECK, () => PRR.reply.checkAll(), 'prr-check-all'];
    let all = null;
    if (next) {
      all = el('button', { type: 'button', class: 'prr-button ' + next[2] }, next[0]);
      all.addEventListener('click', next[1]);
    }
    signature = want;
    actionsButton = actions && actions.menu.button;
    if (!copy && !actions && !said.firstChild) { bar = null; return; }
    bar = UI.shadow('div', 'prr-page-actions', copy && copy.root, copy && copy.failed, all, actions && actions.root, said).host;
    slot.parent.insertBefore(bar, slot.before);
  }
  function drawStrip(ctx, data) {
    const first = ctx.onFiles ? H.firstFile() : null;
    const statuses = pendingRows(data).map((r) => (data.data[r.node_id] || {}).status || null);
    const want = JSON.stringify(statuses);
    if (strip && strip.isConnected && want === stripSignature) return;
    if (strip) strip.remove();
    strip = null;
    stripSignature = want;
    const made = first ? UI.progressStrip.build({ statuses }, { next }) : null;
    if (!made) return;
    strip = UI.shadow('div', 'prr-strip-host', made.root).host;
    first.before(strip);
  }

  P.problem = '';
  P.draw = function (ctx, data) {
    if (!ctx || !data || PRR.isOff()) return;
    drawBar(ctx, data);
    drawStrip(ctx, data);
  };
  P.remove = function () {
    if (bar) bar.remove();
    if (strip) strip.remove();
    said.replaceChildren();
    actionsButton = null;
    bar = strip = null;
  };
})(self.PRR);
