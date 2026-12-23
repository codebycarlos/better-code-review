// The pull request's description on the Conversation page (U13): the box that holds the author's text.
// Conversation tab, as seen signed in (tests/fixtures/real-conversation.html): .js-discussion > rails-partial > div.TimelineItem.js-comment-container
// > div#issue-<n>.TimelineItem-body > div#pullrequest-<n>.timeline-comment. A review comment is never the description, so no
// candidate here may match one: a selector that finds "the first comment text" is wrong on a page that draws reviews first.
(function (PRR) {
  'use strict';
  const D = (PRR.anchors.description = { version: '1' });
  // Tries each candidate in order. elements: the first that finds anything. by: its selector. fallback: the other selectors that also find something.
  const scan = (list) => {
    const tried = list.map(([by, fn]) => { let nodes = []; try { nodes = Array.from(fn()); } catch (e) { /* a bad selector finds nothing */ } return { by, nodes }; });
    const hit = tried.find((t) => t.nodes.length);
    return { elements: hit ? hit.nodes : [], by: hit ? hit.by : '', fallback: tried.filter((t) => t !== hit && t.nodes.length).map((t) => t.by), tried: tried.map((t) => ({ by: t.by, count: t.nodes.length })) };
  };
  const all = (sel) => () => document.querySelectorAll(sel);

  // inside a review, a review thread or a later comment: not the description
  const inReview = (n) => Boolean(n.closest('.js-timeline-item, .review-comment, .js-resolvable-timeline-thread-container, [data-testid="review-thread"], [id^="pullrequestreview-"], [id^="issuecomment-"], [id^="discussion_r"]'));
  const named = (section) => {
    const heading = document.getElementById(section.getAttribute('aria-labelledby'));
    return heading ? /^Description$/.test((heading.textContent || '').trim()) : false;
  };

  D.candidates = [
    ['[data-testid=issue-body]', all('[data-testid="issue-body"]')],
    ['[data-testid=issue-body-viewer]', all('[data-testid="issue-body-viewer"]')],
    ['.js-discussion [id^=pullrequest-].timeline-comment', all('.js-discussion [id^="pullrequest-"].timeline-comment')],
    ['.js-discussion .timeline-comment:first-of-type', () => { const n = document.querySelector('.js-discussion .timeline-comment, .js-comment-container .timeline-comment'); return n && !inReview(n) ? [n] : []; }],
    ['.timeline-comment .comment-body', () => { const n = document.querySelector('.timeline-comment .comment-body'); return n && !inReview(n) ? [n] : []; }],
    // the Overview preview layout (a GitHub feature preview, seen once): a section whose hidden heading says "Description"
    ['section[aria-labelledby]:has(heading=Description)', () => Array.from(document.querySelectorAll('section[aria-labelledby]')).filter(named)]
  ];
  D.find = () => scan(D.candidates);
})(self.PRR);
