// The AI review row under Reviewers on the Conversation page. With no Reviewers section it adds nothing and says so on <html>.
interface Prr { reviewers: { row(): PrrRow | null } }
(function (PRR) {
  'use strict';
  if (PRR.reviewers) return;
  const A = PRR.anchors;
  const html = document.documentElement;
  const UI = (self.PRRUI = self.PRRUI || {});
  const CONVERSATION = /^\/[^/]+\/[^/]+\/pull\/\d+\/?$/;
  const ROW_OP = PRR.contract.message.ROW_OP ?? 'row.op';
  (PRR.config as Prr['config'] & { rowPollMs: number }).rowPollMs = (PRR.config as Prr['config'] & { rowPollMs: number }).rowPollMs ?? 5000;
  const mounted: { key: string; host: HTMLElement | null; row: PrrRow | null; pending: number | null } = { key: '', host: null, row: null, pending: null };
  let running = false;
  let again = false;
  PRR.reviewers = { row: () => mounted.row };

  // data-prr-reviewers-state is row, no-anchor, signed-out, idle or off.
  function stamp(state: string, detail?: unknown) {
    html.dataset.prrReviewersState = state;
    if (detail) html.dataset.prrReviewersDetail = String(detail).slice(0, 200);
    else delete html.dataset.prrReviewersDetail;
  }

  async function call(op: string, fields?: unknown) {
    const failure = { v: PRR.contract.version, ok: false, state: 'host-error', detail: 'The extension was reloaded. Reload this page.' };
    try {
      return (await self.PRR_SWITCH.send({ v: PRR.contract.version, type: ROW_OP, op, fields })) ?? failure;
    } catch (e) { return failure; }
  }

  function remove() {
    if (mounted.row) mounted.row.destroy();
    if (mounted.host) mounted.host.remove();
    mounted.key = '';
    mounted.host = null;
    mounted.row = null;
    mounted.pending = null;
  }

  // the same answer Actions draws its item from
  const newCommits = () => (PRR.reply && PRR.reply.offers ? PRR.reply.offers().newCommits : null);

  function context(page: PrrPageCtx) {
    const changes = (sha: string) => (A.timeline.listsCommit(page, sha) ? '/' + page.owner + '/' + page.repo + '/pull/' + page.pr + '/files/' + sha + '..HEAD' : '');
    // the bar draws from the same answers, so only one of the two asks
    const asked = async (op: string, fields?: unknown) => {
      const reply = await call(op, fields);
      if (op === 'review_status' && mounted.row) PRR.pageActions?.reviewStatus(page, reply as PrrBlockReply);
      return reply;
    };
    return { pr: { owner: page.owner, repo: page.repo, pr: page.pr }, call: asked, words: UI.errors.words, changes, head: () => A.head(), pageUser: () => A.reviewers.userLogin(), pollMs: (PRR.config as Prr['config'] & { rowPollMs: number }).rowPollMs, newCommits, ended: () => { if (PRR.block && PRR.block.reviewEnded) PRR.block.reviewEnded(); } };
  }

  // after point.after when the anchor names one, else last in the block
  function place(point: ReturnType<Prr['anchors']['reviewers']['mountPoint']>) {
    const there = mounted.host!.parentNode === point.parent;
    if (point.after) {
      if (there && mounted.host!.previousElementSibling === point.after) return;
      point.after.after(mounted.host!);
      return;
    }
    const last = point.parent.lastElementChild === mounted.host;
    if (there) { if (last) return; }
    point.parent.appendChild(mounted.host!);
  }

  const summary = (found: ReturnType<Prr['anchors']['reviewers']['find']>) => found.tried.map((t) => t.count + ' ' + t.by).join('; ');

  async function apply() {
    if (running) { again = true; return; }
    running = true;
    try {
      const page = A.pageContext();
      const onConversation = page ? CONVERSATION.test(location.pathname) : false;
      if (!onConversation) { remove(); stamp('idle'); return; }
      if (!A.reviewers.userLogin()) { remove(); stamp('signed-out'); return; }
      const found = A.reviewers.find();
      if (!found.elements.length) { remove(); stamp('no-anchor', summary(found)); return; }
      if (!UI.reviewerRow) { stamp('off', 'The row is not loaded.'); return; }
      const key = page!.owner + '/' + page!.repo + '#' + page!.pr;
      if (key !== mounted.key) {
        remove();
        mounted.key = key;
        mounted.host = PRR.el('div', 'prr-rr-host');
        mounted.row = UI.reviewerRow.mount(mounted.host, context(page!));
      }
      // Back and Forward can restore a cached copy of the row, which has no listeners
      document.querySelectorAll('.prr-rr-host').forEach((other) => { if (other !== mounted.host) other.remove(); });
      place(A.reviewers.mountPoint(found.elements[0]!));
      mounted.row!.redraw();
      // A submitted or deleted comment changes the pending comments the page draws: the row then reads GitHub again.
      const drawn = A.comments ? A.comments.all().filter((c) => A.comments.isPending(c) || c.container.classList.contains('js-pending-review-comment')).length : 0;
      if (mounted.pending !== null && drawn !== mounted.pending) mounted.row!.reread();
      mounted.pending = drawn;
      stamp('row');
    } catch (e) {
      stamp('off', String(e));
    } finally {
      running = false;
      if (again) { again = false; schedule(); }
    }
  }

  const schedule = () => PRR.loop.schedule();
  PRR.loop.register('reviewers', apply, { surfaces: ['reviewers row'], stamp: 'prrReviewers' });
})(self.PRR);
