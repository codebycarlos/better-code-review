// "View changes since my review": a plain link to GitHub's own page for the commits added after your newest review, beside
// "View reviewed changes" on the Conversation tab of an open pull request. It reads only the open page and sends nothing.
(function (PRR) {
  'use strict';
  if (PRR.sinceReview) return;
  const A = PRR.anchors;

  // the link to draw, or null
  function wanted(page) {
    if (!page || !page.onConversation) return null;
    const pull = A.timeline.pull(page);
    if (!pull || !pull.open) return null;
    const review = A.timeline.myReview(page, A.reviewers.userLogin());
    return review && review.commit !== pull.head ? { after: review.link, href: review.href + '..HEAD' } : null;
  }

  function draw(page) {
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

  PRR.sinceReview = { draw };
  PRR.loop.register('since', () => draw(A.pageContext()));
})(self.PRR);
