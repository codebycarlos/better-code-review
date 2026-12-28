// The page itself: which pull request, which kind of page, which commit.
// Selectors that name GitHub's markup live in content/anchors/ only. ANCHORS_VERSION is stamped on <html data-prr-anchors>.
// Classic page: [data-url*="end_commit_oid="] is the head commit, .file[data-tagsearch-path] is one box per file.
// The React page is named below by its diff cells and review threads (proven signed in, read-only; see anchors/comments.js).
interface PrrPageContext { owner: string; repo: string; pr: string; onFiles: boolean; onConversation: boolean; wholeDiff: boolean }
type PrrPageKind = 'classic' | 'react' | 'unknown';
type PrrCandidates = [string, () => Iterable<HTMLElement> | ArrayLike<HTMLElement>][];
interface PrrScan { elements: HTMLElement[]; by: string; tried: { by: string; count: number }[] }
interface PrrScanner { version: string; candidates: PrrCandidates; find(): PrrScan }
interface PrrAnchors {
  ANCHORS_VERSION: string;
  REACT: { verified: boolean; detect: string };
  pageContext(): PrrPageContext | null;
  pageKind(): PrrPageKind;
  head(): string;
  restartClock(): void;
  kept<T>(look: () => T): () => T;
  waiting(): boolean;
  comments: PrrAnchorsComments;
  header: PrrAnchorsHeader;
  submit: PrrAnchorsSubmit;
  reviewers: PrrAnchorsReviewers;
  checks: PrrAnchorsChecks;
  files: PrrAnchorsFiles;
  hunks: PrrScanner;
  resolve: PrrAnchorsResolve;
  description: PrrScanner;
  tabs: PrrAnchorsTabs;
  layout: PrrAnchorsLayout;
  unfinished: PrrAnchorsUnfinished;
  timeline: PrrAnchorsTimeline;
}
interface Prr { anchors: PrrAnchors }
(function (PRR: Prr) {
  'use strict';
  const A = (PRR.anchors = { ANCHORS_VERSION: '3' } as PrrAnchors);
  document.documentElement.dataset.prrAnchors = A.ANCHORS_VERSION;

  // A look over the whole page, answered from the last one while the page is as it was. Every attribute a kept look reads is listed.
  let version = 0, seen: MutationObserver | null = null;
  const moved = () => { version++; };
  A.kept = <T>(look: () => T) => {
    let at = -1, value: T;
    return () => {
      if (!seen) {
        seen = new MutationObserver(moved);
        seen.observe(document, { subtree: true, childList: true, characterData: true, attributes: true,
          attributeFilter: ['id', 'class', 'role', 'data-testid', 'data-component', 'data-tagsearch-path', 'data-marker-navigation-comment-id', 'data-marker-navigation-thread-reply'] });
      }
      // changes not yet handed to the observer count too
      if (seen.takeRecords().length) moved();
      if (at !== version) { value = look(); at = version; }
      return value;
    };
  };

  A.REACT = { verified: true, detect: 'td[data-diff-cell], [data-testid="review-thread"], [data-marker-navigation-comment-id], [data-diff-type], [class*="diffLineRow"]' };

  A.pageContext = function () {
    const m = location.pathname.match(/^\/([^/]+)\/([^/]+)\/pull\/(\d+)(\/.*)?$/);
    // onConversation: the pull request's first tab, /pull/<n> with nothing after it
    return m ? { owner: m[1]!, repo: m[2]!, pr: m[3]!, onFiles: /^\/(files|changes)(\/|$)/.test(m[4] || ''), onConversation: /^\/?$/.test(m[4] || ''),
      // false while GitHub shows one commit or a range, which leaves threads off the page
      wholeDiff: !/^\/(files|changes)\/[^/]/.test(m[4] || '') } : null;
  };

  // 'classic' (table diff), 'react' (the newer page) or 'unknown' (nothing drawn yet).
  A.pageKind = function () {
    if (document.querySelector('.file[data-tagsearch-path]') || document.querySelector('table.diff-table')) return 'classic';
    if (document.querySelector(A.REACT.detect)) return 'react';
    return 'unknown';
  };

  A.head = function () {
    const node = document.querySelector('[data-url*="end_commit_oid="]');
    const m = (node ? node.getAttribute('data-url')! : '').match(/end_commit_oid=([0-9a-f]{40})/);
    return m ? m[1]! : '';
  };

  let since = Date.now(), at = location.pathname;
  A.restartClock = () => { since = Date.now(); };
  // True while the diff has not drawn yet: the loop waits and says nothing.
  A.waiting = () => {
    // GitHub moves between tabs without a load: the new page gets the whole wait
    if (at !== location.pathname) { at = location.pathname; since = Date.now(); }
    return A.pageKind() === 'unknown' && Date.now() - since < PRR.config.graceMs;
  };
})(self.PRR);
