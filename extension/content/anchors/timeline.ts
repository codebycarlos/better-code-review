// The Conversation timeline: your newest review, GitHub's "View reviewed changes" link on it, the commit rows and the head commit.
// Classic markup is read from public pages. The signed-in React page shows commit rows that link to /changes/<commit> and carries the
// same embedded data; its review entry with a "View reviewed changes" link has not been seen, so anything unclear reads as nothing.
interface PrrMyReview { link: HTMLAnchorElement; commit: string; href: string }
interface PrrMyComment { menu: HTMLElement; commit: string; href: string; hash: string }
interface PrrAnchorsTimeline {
  pull(page: { pr: string }): { head: string; open: boolean } | null;
  myReview(page: PrrPageContext, login: string): PrrMyReview | null;
  myComments(page: PrrPageContext, login: string): PrrMyComment[];
  newerThan(page: PrrPageContext, head: string, commit: string): boolean;
  listsCommit(page: PrrPageContext, sha: string): boolean;
}
(function (PRR: Prr) {
  'use strict';
  const T = (PRR.anchors.timeline = {} as PrrAnchorsTimeline);
  const all = <E extends Element = HTMLElement>(sel: string, from?: ParentNode) => Array.from((from || document).querySelectorAll<E>(sel));
  const words = (node: Node) => (node.textContent || '').replace(/\s+/g, ' ').trim();
  const path = (node: Element) => String(node.getAttribute('href') ?? '').replace(/^https:\/\/github\.com/i, '').split(/[?#]/)[0]!;
  const base = (page: PrrPageContext) => ('/' + page.owner + '/' + page.repo + '/pull/' + page.pr + '/').toLowerCase();
  // the part of a link after this pull request's own address, or ''
  const under = (page: PrrPageContext, node: Element) => (path(node).toLowerCase().startsWith(base(page)) ? path(node).slice(base(page).length) : '');

  const ITEM = '[data-testid="timeline-item"]';
  const GITHUB_LINK = 'View reviewed changes';
  // links inside comments are not GitHub's: anyone can write one
  const written = (a: Element) => a.closest('.comment-body, .markdown-body') !== null;
  const isGitHubs = (a: Element) => words(a) === GITHUB_LINK && !written(a);

  // {head, open} from the page's own data, or null. After a soft navigation it can belong to another pull request.
  T.pull = function (page) {
    for (const script of all('script[data-target="react-app.embeddedData"]')) {
      try {
        const pull = JSON.parse(script.textContent!).payload.pullRequestsLayoutRoute.pullRequest;
        if (String(pull.number) === page.pr && /^[0-9a-f]{40}$/.test(pull.headSha)) return { head: pull.headSha, open: ['OPEN', 'DRAFT'].includes(String(pull.state).toUpperCase()) };
      } catch (e) { /* another app's data */ }
    }
    return null;
  };

  function author(entry: Element) {
    const named = entry.querySelector<HTMLElement>('a.author, a[data-hovercard-url^="/users/"]:not(:empty)');
    if (named) return words(named) || path(named).slice(1);
    const said = entry.querySelector('[aria-label^="Review comment by "]');
    return said ? said.getAttribute('aria-label')!.slice('Review comment by '.length) : '';
  }

  const links = (entry: Element) => all<HTMLAnchorElement>('a[href]', entry).filter(isGitHubs);
  const reviewedIn = (page: PrrPageContext, link: Element | null | undefined) => (link ? under(page, link).match(/^(?:files|changes)\/([0-9a-f]{40})$/) : null);
  const later = (a: Node, b: Node) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

  function entries() {
    const found = new Set<Element>();
    all('[id^="pullrequestreview-"]').filter((n) => /^pullrequestreview-\d+$/.test(n.id)).forEach((n) => found.add(n.closest(ITEM) || n));
    all('a[href]').filter(isGitHubs).forEach((a) => {
      const entry = a.closest(ITEM) || a.closest('[id^="pullrequestreview-"]');
      if (entry) found.add(entry);
    });
    return Array.from(found).sort((a, b) => (later(a, b) ? -1 : 1));
  }

  const moreBelow = (entry: Element) => all('button, a').some((n) => /^Load more|hidden (items|conversations)$/i.test(words(n)) && later(entry, n) && !entry.contains(n));

  // Your newest review's GitHub link and the commit it names, or null. The link holds no commit after the branch was rewritten.
  T.myReview = function (page, login) {
    if (!login) return null;
    const mine = entries().filter((e) => author(e).toLowerCase() === login.toLowerCase());
    const entry = mine[mine.length - 1];
    if (!entry || moreBelow(entry)) return null;
    const link = links(entry)[0]!;
    const m = reviewedIn(page, link);
    return m ? { link, commit: m[1]!, href: path(link) } : null;
  };

  // Your own review comments that opened a thread, on the classic page: the comment's menu, the commit of the review it was sent
  // with, and the file's anchor ('' when the thread names none). A reply may belong to another review, so it is left out.
  const COMMENT = '[id^="discussion_r"], [id^="r"].review-comment';
  T.myComments = function (page, login) {
    if (!login) return [];
    const same = (entry: Element) => author(entry).toLowerCase() === login.toLowerCase();
    return all(COMMENT).filter((c) => /^(discussion_)?r\d+$/.test(c.id)).map((comment) => {
      const holder = comment.closest('.js-comments-holder');
      const review = comment.closest('[id^="pullrequestreview-"]');
      const menu = comment.querySelector<HTMLElement>('.timeline-comment-actions details > details-menu');
      const who = comment.querySelector('a.author');
      if (!holder || !review || !menu || !who || holder.querySelector(COMMENT) !== comment) return null;
      if (words(who).toLowerCase() !== login.toLowerCase()) return null;
      const entry = review.closest(ITEM) || review;
      const link = same(entry) ? links(entry)[0] : null;
      const m = reviewedIn(page, link);
      if (!m) return null;
      const thread = comment.closest('.js-comment-container, review-thread-collapsible');
      const file = thread ? all('a[href*="#diff-"]', thread).find((a) => !written(a) && under(page, a).startsWith('files')) : null;
      const hash = file ? /#diff-[0-9a-f]{64}$/.exec(file.getAttribute('href')!) : null;
      return { menu, commit: m[1]!, href: path(link!), hash: hash ? hash[0] : '' };
    }).filter(Boolean) as PrrMyComment[];
  };

  // The commits the timeline lists as the pull request's own, in page order. Links inside comments do not count.
  function commitRows(page: PrrPageContext) {
    return all('a[href]').filter((a) => !written(a)).map((a) => {
      const m = under(page, a).match(/^(commits|changes)\/([0-9a-f]{40})$/);
      return m && (m[1] === 'commits' || a.closest('[data-testid="timeline-commit-row"]') !== null) ? m[2]! : '';
    }).filter(Boolean);
  }

  // Whether commits came after this one. The page's head can be older than your review when the author pushed while the tab was
  // open: then the head is in no commit row and the reviewed commit is the last one, and GitHub answers that range with a 404.
  T.newerThan = function (page, head, commit) {
    if (commit === head) return false;
    const rows = commitRows(page);
    return rows.includes(head) || rows[rows.length - 1] !== commit;
  };

  // Whether the timeline lists this commit. A rewritten commit is not listed, and a range from it is a 404.
  T.listsCommit = (page, sha) => commitRows(page).includes(sha);
})(self.PRR);
