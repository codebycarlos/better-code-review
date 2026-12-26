// An invented Conversation timeline in the shape of GitHub's classic page. The stories and since-review.spec.ts both draw it.
export const HEAD = 'a'.repeat(40);
export const OLD = 'b'.repeat(40);
export const PR = '/acme/widgets/pull/42';
const BUTTON = 'Button--invisible Button--small Button';

// commit: the reviewed one, '' after a rewrite (GitHub's link then names none), null when the entry has no link at all
export function review(id: number, who: string, commit: string | null, text?: string) {
  const link = commit === null ? '' : '<div class="ml-md-2 flex-shrink-0"><a href="' + PR + '/files' + (commit ? '/' + commit : '') + '" class="' + BUTTON + '">' +
    '<span class="Button-content"><span class="Button-label">View reviewed changes</span></span></a></div>';
  return '<div class="js-comment" id="pullrequestreview-' + id + '"><div class="TimelineItem"><div class="TimelineItem-body d-flex flex-justify-between">' +
    '<div class="flex-auto"><strong><a class="author Link--primary text-bold" href="/' + who + '">' + who + '</a></strong> ' + (text || 'reviewed') + '</div>' + link + '</div></div></div>';
}

// a review holding one thread, with the comment's menu as GitHub draws it
export const comment = (id: number, who: string, file?: string) => '<div class="js-comments-holder"><div class="timeline-comment-group review-comment" id="discussion_r' + id + '">' +
  '<h3><a class="author Link--primary" href="/' + who + '">' + who + '</a></h3><div class="timeline-comment-actions"><details><summary>Show options</summary>' +
  '<details-menu class="dropdown-menu" role="menu"><button type="button" class="dropdown-item btn-link" role="menuitem">Quote reply</button></details-menu></details></div>' +
  '<div class="comment-body markdown-body">Please add a test.</div></div>' + (file || '') + '</div>';
export const thread = (inside: string, hash: string) => '<div class="js-comment-container"><a href="' + PR + '/files#diff-' + hash + '">src/basket.js</a>' + inside + '</div>';
export const reviewWith = (id: number, who: string, commit: string | null, inside: string) => review(id, who, commit).replace(/<\/div>$/, inside + '</div>');

export const commitRow = (sha: string) => '<div class="TimelineItem"><div class="TimelineItem-body"><code><a class="Link--secondary" href="' + PR + '/commits/' + sha + '">Add a basket total</a></code></div></div>';

export const loadMore = '<form class="ajax-pagination-form"><button type="submit" class="ajax-pagination-btn">12 hidden items</button><button type="submit" class="ajax-pagination-btn">Load more…</button></form>';

export const pullData = ({ head = HEAD, state = 'OPEN', number = 42 } = {}) => '<script type="application/json" data-target="react-app.embeddedData">' +
  JSON.stringify({ payload: { pullRequestsLayoutRoute: { pullRequest: { number, headSha: head, state } } } }) + '</script>';
