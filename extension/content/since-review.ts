// "View changes since my review": a plain link to GitHub's own page for the commits added after your newest review, beside
// "View reviewed changes" on the Conversation tab of an open pull request, and "View changes since this comment" in the menu of
// your own comments. It reads only the open page and sends nothing.
interface Prr { sinceReview: { draw(page: PrrPageCtx | null): void } }
(function (PRR) {
  'use strict';
  if (PRR.sinceReview) return;
  const A = PRR.anchors;

  // the pull request's data when it is open and this is its Conversation tab, else null
  function openPull(page: PrrPageCtx | null) {
    const pull = page && page.onConversation ? A.timeline.pull(page) : null;
    return pull && pull.open ? pull : null;
  }

  // the link to draw, or null
  function wanted(page: PrrPageCtx | null) {
    const pull = openPull(page);
    if (!pull) return null;
    const review = A.timeline.myReview(page!, A.reviewers.userLogin());
    return review && A.timeline.newerThan(page!, pull.head, review.commit) ? { after: review.link, href: review.href + '..HEAD' } : null;
  }

  function drawReview(page: PrrPageCtx | null) {
    const want = wanted(page);
    const drawn = Array.from(document.querySelectorAll('.prr-since'));
    const there = want ? drawn.find((n) => want.after.nextElementSibling === n && n.getAttribute('href') === want.href) : null;
    drawn.forEach((n) => { if (n !== there) n.remove(); });
    if (!want || there) return;
    const link = PRR.el('a', '', 'View changes since my review');
    link.className = 'prr-since ' + want.after.className;
    link.href = want.href;
    link.style.marginLeft = '8px';
    want.after.after(link);
  }

  // "View changes since this comment", with the extension's items in the three-dot menu of each comment of yours that has newer commits
  function drawComments(page: PrrPageCtx | null) {
    const pull = openPull(page);
    const want = new Map<Element, string>();
    if (pull) {
      A.timeline.myComments(page!, A.reviewers.userLogin()).forEach((c) => {
        if (A.timeline.newerThan(page!, pull.head, c.commit)) want.set(c.menu, c.href + '..HEAD' + c.hash);
      });
    }
    document.querySelectorAll('.prr-since-comment').forEach((n) => {
      const divider = n.parentElement!.querySelector('.prr-menu-divider');
      // the extension's items may arrive after the link: it moves up to sit with them
      if (want.get(n.parentElement!) !== n.getAttribute('href')) n.remove();
      else { want.delete(n.parentElement!); if (divider && !(n.compareDocumentPosition(divider) & Node.DOCUMENT_POSITION_FOLLOWING)) divider.before(n); }
    });
    want.forEach((href, menu) => {
      const link = PRR.el('a', '', 'View changes since this comment');
      link.className = 'prr-since-comment dropdown-item btn-link';
      link.setAttribute('role', 'menuitem');
      link.href = href;
      const divider = menu.querySelector('.prr-menu-divider');
      if (divider) divider.before(link); else menu.append(link);
    });
  }

  function draw(page: PrrPageCtx | null) {
    drawReview(page);
    drawComments(page);
  }

  PRR.sinceReview = { draw };
  PRR.loop.register('since', () => draw(A.pageContext()));
})(self.PRR);
