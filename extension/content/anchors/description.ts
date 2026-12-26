// The pull request's description on the Conversation page (U13): the box that holds the author's text.
// Conversation tab, as seen signed in (tests/fixtures/real-conversation.html): .js-discussion > rails-partial > div.TimelineItem.js-comment-container
// > div#issue-<n>.TimelineItem-body > div#pullrequest-<n>.timeline-comment. A review comment is never the description, so no
// candidate here may match one: a selector that finds "the first comment text" is wrong on a page that draws reviews first.
(function (PRR: Prr) {
  'use strict';
  const D = (PRR.anchors.description = { version: '1' } as PrrScanner);
  // Tries each candidate in order. elements: the first that finds anything. by: its selector.
  const scan = (list: PrrCandidates): PrrScan => {
    const tried = list.map(([by, fn]) => { let nodes: HTMLElement[] = []; try { nodes = Array.from(fn()); } catch (e) { /* a bad selector finds nothing */ } return { by, nodes }; });
    const hit = tried.find((t) => t.nodes.length);
    return { elements: hit ? hit.nodes : [], by: hit ? hit.by : '', tried: tried.map((t) => ({ by: t.by, count: t.nodes.length })) };
  };
  const all = (sel: string) => () => document.querySelectorAll<HTMLElement>(sel);

  // inside a review, a review thread or a later comment: not the description
  const inReview = (n: Element) => Boolean(n.closest('.js-timeline-item, .review-comment, .js-resolvable-timeline-thread-container, [data-testid="review-thread"], [id^="pullrequestreview-"], [id^="issuecomment-"], [id^="discussion_r"]'));
  const named = (section: Element) => {
    const heading = document.getElementById(section.getAttribute('aria-labelledby')!);
    return heading ? /^Description$/.test((heading.textContent || '').trim()) : false;
  };

  D.candidates = [
    ['[data-testid=issue-body]', all('[data-testid="issue-body"]')],
    ['[data-testid=issue-body-viewer]', all('[data-testid="issue-body-viewer"]')],
    ['.js-discussion [id^=pullrequest-].timeline-comment', all('.js-discussion [id^="pullrequest-"].timeline-comment')],
    ['.js-discussion .timeline-comment:first-of-type', () => { const n = document.querySelector<HTMLElement>('.js-discussion .timeline-comment, .js-comment-container .timeline-comment'); return n && !inReview(n) ? [n] : []; }],
    ['.timeline-comment .comment-body', () => { const n = document.querySelector<HTMLElement>('.timeline-comment .comment-body'); return n && !inReview(n) ? [n] : []; }],
    // the Overview preview layout (a GitHub feature preview, seen once): a section whose hidden heading says "Description"
    ['section[aria-labelledby]:has(heading=Description)', () => Array.from(document.querySelectorAll<HTMLElement>('section[aria-labelledby]')).filter(named)]
  ];
  D.find = () => scan(D.candidates);
})(self.PRR);
