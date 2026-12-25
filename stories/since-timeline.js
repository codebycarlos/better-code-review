// An invented Conversation timeline in the shape of GitHub's classic page. The stories and since-review.spec.js both draw it.
export const HEAD = 'a'.repeat(40);
export const OLD = 'b'.repeat(40);
export const PR = '/acme/widgets/pull/42';
const BUTTON = 'Button--invisible Button--small Button';

// commit: the reviewed one, '' after a rewrite (GitHub's link then names none), null when the entry has no link at all
export function review(id, who, commit, text) {
  const link = commit === null ? '' : '<div class="ml-md-2 flex-shrink-0"><a href="' + PR + '/files' + (commit ? '/' + commit : '') + '" class="' + BUTTON + '">' +
    '<span class="Button-content"><span class="Button-label">View reviewed changes</span></span></a></div>';
  return '<div class="js-comment" id="pullrequestreview-' + id + '"><div class="TimelineItem"><div class="TimelineItem-body d-flex flex-justify-between">' +
    '<div class="flex-auto"><strong><a class="author Link--primary text-bold" href="/' + who + '">' + who + '</a></strong> ' + (text || 'reviewed') + '</div>' + link + '</div></div></div>';
}

export const commitRow = (sha) => '<div class="TimelineItem"><div class="TimelineItem-body"><code><a class="Link--secondary" href="' + PR + '/commits/' + sha + '">Add a basket total</a></code></div></div>';

export const loadMore = '<form class="ajax-pagination-form"><button type="submit" class="ajax-pagination-btn">12 hidden items</button><button type="submit" class="ajax-pagination-btn">Load more…</button></form>';

export const pullData = ({ head = HEAD, state = 'OPEN', number = 42 } = {}) => '<script type="application/json" data-target="react-app.embeddedData">' +
  JSON.stringify({ payload: { pullRequestsLayoutRoute: { pullRequest: { number, headSha: head, state } } } }) + '</script>';
