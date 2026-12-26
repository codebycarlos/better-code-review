// What a pull request page says about your unfinished review: GitHub's own count of pending comments, whether the whole
// Conversation timeline is drawn, whether the pull request is over, and its title.
interface PrrAnchorsUnfinished {
  total(): number | null;
  bare(): boolean;
  marked(): boolean;
  wholeTimeline(): boolean;
  stale(): boolean;
  loaded(): boolean;
  closed(): boolean;
  title(ctx: { owner: string; repo: string; pr: string }): string | null;
}
(function (PRR: Prr) {
  'use strict';
  const U = (PRR.anchors.unfinished = {} as PrrAnchorsUnfinished);
  const digits = (node: Node | null) => (node && /^\s*\d+\s*$/.test(node.textContent || '') ? Number(node.textContent) : null);
  const buttons = () => PRR.anchors.submit.find().elements.filter((n) => n.matches('button, summary'));

  // The number GitHub states, or null. It covers every file, which the comments drawn on the page do not.
  U.total = () => {
    const classic = digits(document.querySelector('.js-pending-review-comment-count'));
    if (classic !== null) return classic;
    const counted = buttons().map((b) => digits(PRR.anchors.submit.counter(b))).filter((n) => n !== null);
    return counted.length ? counted[0] : null;
  };
  // the button is there and states no number at all
  U.bare = () => { const all = buttons(); return all.length > 0 && all.every((b) => !/\d/.test(b.textContent || '')); };

  U.marked = () => !!document.querySelector('.js-discussion .is-pending, .js-discussion .js-pending-review-comment, [data-testid="pending-badge"]');
  // True when nothing of the classic timeline is left to load, so a pending review would be on the page.
  U.wholeTimeline = () => {
    const timeline = document.querySelector('.js-discussion');
    return !!timeline && document.readyState !== 'loading' && !timeline.querySelector('.ajax-pagination-form') &&
      !/\d+ hidden (items?|conversations?)/.test(timeline.textContent || '');
  };
  // Turbo shows a cached copy of a page while it fetches the real one
  U.stale = () => document.documentElement.hasAttribute('data-turbo-preview');
  U.loaded = () => document.readyState === 'complete' && !U.stale();

  U.closed = () => Array.from(document.querySelectorAll('.gh-header .State, .gh-header-meta .State, [data-testid="header-state"], [data-testid="issue-pr-title-metadata"] [data-status]'))
    .some((n) => /merged|closed/i.test([n.textContent, n.getAttribute('title'), n.getAttribute('data-status')].join(' ')));

  // The title from the tab's own name, or null while the tab still names another page.
  U.title = (ctx) => {
    const m = /^(.*?) by [^ ]+ · Pull Request #(\d+) · ([^ ]+)/.exec(document.title);
    return m && m[2] === ctx.pr && m[3]!.toLowerCase() === (ctx.owner + '/' + ctx.repo).toLowerCase() ? m[1]! : null;
  };
})(self.PRR);
