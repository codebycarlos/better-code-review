// The Conversation timeline: your newest review, GitHub's "View reviewed changes" link on it, the commit rows and the head commit.
// Classic markup is read from public pages. The signed-in React page shows commit rows that link to /changes/<commit> and carries the
// same embedded data; its review entry with a "View reviewed changes" link has not been seen, so anything unclear reads as nothing.
(function (PRR) {
  'use strict';
  const T = (PRR.anchors.timeline = {});
  const all = (sel, from) => Array.from((from || document).querySelectorAll(sel));
  const words = (node) => (node.textContent || '').replace(/\s+/g, ' ').trim();
  const path = (node) => String(node.getAttribute('href') ?? '').replace(/^https:\/\/github\.com/i, '').split(/[?#]/)[0];
  const base = (page) => ('/' + page.owner + '/' + page.repo + '/pull/' + page.pr + '/').toLowerCase();
  // the part of a link after this pull request's own address, or ''
  const under = (page, node) => (path(node).toLowerCase().startsWith(base(page)) ? path(node).slice(base(page).length) : '');

  const ITEM = '[data-testid="timeline-item"]';
  const GITHUB_LINK = 'View reviewed changes';
  // links inside comments are not GitHub's: anyone can write one
  const written = (a) => a.closest('.comment-body, .markdown-body') !== null;
  const isGitHubs = (a) => words(a) === GITHUB_LINK && !written(a);

  // {head, open} from the page's own data, or null. After a soft navigation it can belong to another pull request.
  T.pull = function (page) {
    for (const script of all('script[data-target="react-app.embeddedData"]')) {
      try {
        const pull = JSON.parse(script.textContent).payload.pullRequestsLayoutRoute.pullRequest;
        if (String(pull.number) === page.pr && /^[0-9a-f]{40}$/.test(pull.headSha)) return { head: pull.headSha, open: String(pull.state).toUpperCase() === 'OPEN' };
      } catch (e) { /* another app's data */ }
    }
    return null;
  };

  function author(entry) {
    const named = entry.querySelector('a.author, a[data-hovercard-url^="/users/"]:not(:empty)');
    if (named) return words(named) || path(named).slice(1);
    const said = entry.querySelector('[aria-label^="Review comment by "]');
    return said ? said.getAttribute('aria-label').slice('Review comment by '.length) : '';
  }

  const links = (entry) => all('a[href]', entry).filter(isGitHubs);
  const later = (a, b) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

  function entries() {
    const found = new Set();
    all('[id^="pullrequestreview-"]').filter((n) => /^pullrequestreview-\d+$/.test(n.id)).forEach((n) => found.add(n.closest(ITEM) || n));
    all('a[href]').filter(isGitHubs).forEach((a) => {
      const entry = a.closest(ITEM) || a.closest('[id^="pullrequestreview-"]');
      if (entry) found.add(entry);
    });
    return Array.from(found).sort((a, b) => (later(a, b) ? -1 : 1));
  }

  const moreBelow = (entry) => all('button, a').some((n) => /^Load more|hidden (items|conversations)$/i.test(words(n)) && later(entry, n) && !entry.contains(n));

  // Your newest review's GitHub link and the commit it names, or null. The link holds no commit after the branch was rewritten.
  T.myReview = function (page, login) {
    if (!login) return null;
    const mine = entries().filter((e) => author(e).toLowerCase() === login.toLowerCase());
    const entry = mine[mine.length - 1];
    if (!entry || moreBelow(entry)) return null;
    const link = links(entry)[0];
    const m = link ? under(page, link).match(/^(?:files|changes)\/([0-9a-f]{40})$/) : null;
    return m ? { link, commit: m[1], href: path(link) } : null;
  };

  // Whether the timeline lists this commit as one of the pull request's own. A rewritten commit is not listed, and a range from it is a 404.
  // Links inside comments do not count: anyone can write one.
  T.listsCommit = function (page, sha) {
    const rows = all('a[href]').filter((a) => !written(a));
    return rows.some((a) => under(page, a) === 'commits/' + sha || (under(page, a) === 'changes/' + sha && a.closest('[data-testid="timeline-commit-row"]') !== null));
  };
})(self.PRR);
