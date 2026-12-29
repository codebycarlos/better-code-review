// Tells the worker what is unfinished on this pull request, for the side panel's list (lib/seen.js).
type PrrPageCtx = NonNullable<ReturnType<Prr['anchors']['pageContext']>>;
interface Prr { seen: { read(ctx: PrrPageCtx): void; pending(): number } }
(function (PRR) {
  'use strict';
  if (PRR.seen) return;
  const A = PRR.anchors, U = A.unfinished;
  let last = { key: '', page: '', kept: '' }, keptChanges = 0, counted = '';
  // a Submit review button with no number means none are pending, once GitHub has had this long to add the number
  const QUIET_MS = 3000;
  let bare: { path: string; at: number } | null = null, lastCount: { key: string; total: number | null } = { key: '', total: null };
  // the count the worker last answered with, for the pull request and login it was asked about
  let stated = { key: '', pending: 0 };
  const recordKey = (login: string | null, ctx: PrrPageCtx) => 'prr.seen.' + String(login).toLowerCase() + ' ' + (ctx.owner + '/' + ctx.repo).toLowerCase() + '#' + ctx.pr;
  const loginNow = () => { const meta = document.querySelector('meta[name="user-login"]'); return meta ? meta.getAttribute('content') : ''; };
  function state(key: string, pending?: number) {
    const before = pendingCount();
    stated = { key, pending: pending || 0 };
    if (pendingCount() !== before) PRR.block.redrawBar();
  }
  function pendingCount() {
    const ctx = A.pageContext(), login = loginNow();
    return ctx && login && stated.key === recordKey(login, ctx) ? stated.pending : 0;
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    const ctx = A.pageContext();
    if (area !== 'local' || !ctx) return;
    // another tab of this pull request has seen a different count
    const record = changes[recordKey(loginNow(), ctx)];
    if (record) state(recordKey(loginNow(), ctx), (record.newValue && (record.newValue as { pending: number }).pending) as number);
    const kept = changes['prr.comments.' + (ctx.owner + '/' + ctx.repo).toLowerCase() + '#' + ctx.pr];
    if (!kept) return;
    PRR.block.kept(((kept.newValue || {}) as { comments?: Record<string, { request?: string }> }).comments || {});
    keptChanges += 1;
    PRR.loop.schedule();
  });

  function read(ctx: PrrPageCtx) {
    const login = loginNow();
    const title = U.title(ctx);
    // a tab not yet named for this pull request may still show the one before
    if (!login || title === null || U.stale()) return;
    // marks are kept under node ids, which a classic comment does not carry on the page: the read of the pull request has them
    const data = PRR.block.state().data as { comments?: { id?: unknown; node_id?: string }[] } | null;
    const nodes = new Map(((data && data.comments) || []).map((c) => [String(c.id), c.node_id]));
    const drawn = PRR.block.onPage().filter((p) => !p.issue && A.comments.isPending(p.comment)).map((p) => String(p.nodeId || nodes.get(String(p.id)) || p.id));
    let total = U.total();
    if (total) counted = location.pathname;
    // certain zero with no number on the page: the whole timeline without a pending review, or a count that was here and has gone
    if (total === null && !drawn.length && !U.marked() && ((ctx.onConversation && U.wholeTimeline()) || (counted === location.pathname && U.bare()))) total = 0;
    if (total === null && ctx.onFiles && !drawn.length && !U.marked() && U.loaded() && U.bare()) {
      if (!bare || bare.path !== location.pathname) {
        bare = { path: location.pathname, at: Date.now() };
        setTimeout(() => PRR.loop.schedule(), QUIET_MS + 100);
      } else if (Date.now() - bare.at >= QUIET_MS) total = 0;
    } else bare = null;

    const key = login + ' ' + ctx.owner + '/' + ctx.repo + '#' + ctx.pr;
    const page = JSON.stringify([total, drawn, U.closed(), title]);
    const kept = String(keptChanges);
    const visit = key !== last.key;
    // GitHub's count moved: comments were added, submitted or deleted, so what was read before is old
    if (total !== null) {
      const moved = lastCount.key === key && lastCount.total !== total;
      lastCount = { key, total };
      if (moved) PRR.block.refresh();
    }
    if (!visit && page === last.page && kept === last.kept) return;
    // only a note or a draft changed: this tab's count may be old by now, so it is not sent again
    const onlyKept = !visit && page === last.page;
    last = { key, page, kept };
    PRR.block.ask(PRR.contract.op.PR_SEEN, { login, owner: ctx.owner, repo: ctx.repo, pr: ctx.pr, title,
      total: onlyKept ? null : total, drawn: onlyKept ? [] : drawn, closed: U.closed(), visit })
      .then((reply) => {
        if (!reply.ok) { last = { key: '', page: '', kept: '' }; return; }
        state(recordKey(login, ctx), reply.pending);
      });
  }
  PRR.seen = { read, pending: pendingCount };
})(self.PRR);
