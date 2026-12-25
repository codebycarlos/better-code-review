// Tells the worker what is unfinished on this pull request, for the side panel's list (lib/seen.js).
(function (PRR) {
  'use strict';
  if (PRR.seen) return;
  const A = PRR.anchors, U = A.unfinished;
  let last = { key: '', page: '', kept: '' }, keptChanges = 0, counted = '';

  chrome.storage.onChanged.addListener((changes, area) => {
    const ctx = A.pageContext();
    if (area !== 'local' || !ctx || !changes['prr.comments.' + (ctx.owner + '/' + ctx.repo).toLowerCase() + '#' + ctx.pr]) return;
    keptChanges += 1;
    PRR.loop.schedule();
  });

  function read(ctx) {
    const meta = document.querySelector('meta[name="user-login"]');
    const login = meta ? meta.getAttribute('content') : '';
    const title = U.title(ctx);
    // a tab not yet named for this pull request may still show the one before
    if (!login || title === null || U.stale()) return;
    const drawn = PRR.block.onPage().filter((p) => !p.issue && A.comments.isPending(p.comment)).map((p) => String(p.nodeId || p.id));
    let total = U.total();
    if (total) counted = location.pathname;
    // certain zero with no number on the page: the whole timeline without a pending review, or a count that was here and has gone
    if (total === null && !drawn.length && !U.marked() && ((ctx.onConversation && U.wholeTimeline()) || (counted === location.pathname && U.bare()))) total = 0;

    const key = login + ' ' + ctx.owner + '/' + ctx.repo + '#' + ctx.pr;
    const page = JSON.stringify([total, drawn, U.closed(), title]);
    const kept = String(keptChanges);
    const visit = key !== last.key;
    if (!visit && page === last.page && kept === last.kept) return;
    // only a note or a draft changed: this tab's count may be old by now, so it is not sent again
    const onlyKept = !visit && page === last.page;
    last = { key, page, kept };
    PRR.block.ask(PRR.contract.op.PR_SEEN, { login, owner: ctx.owner, repo: ctx.repo, pr: ctx.pr, title,
      total: onlyKept ? null : total, drawn: onlyKept ? [] : drawn, closed: U.closed(), visit })
      .then((reply) => { if (!reply.ok) last = { key: '', page: '', kept: '' }; });
  }
  PRR.seen = { read };
})(self.PRR);
