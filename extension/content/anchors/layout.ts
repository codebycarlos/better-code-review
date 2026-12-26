// Which pull request layout GitHub drew: none, react (the new Files changed), classic, preview (the Conversation tab is named Overview), loading or unknown.
type PrrLayoutKind = PrrPageKind | 'none' | 'preview' | 'loading';
interface PrrAnchorsLayout { recognised(): string; left(): number; kind(): PrrLayoutKind }
(function (PRR: Prr) {
  'use strict';
  const A = PRR.anchors;
  if (A.layout) return;
  const L = (A.layout = {} as PrrAnchorsLayout);
  const PULL = /^\/[^/]+\/[^/]+\/pull\/\d+(?:\/|$)/;
  const CHANGES = /^\/[^/]+\/[^/]+\/pull\/\d+\/changes(?:\/|$)/;
  const FILES = /^\/[^/]+\/[^/]+\/pull\/\d+\/(?:files|changes)(?:\/|$)/;
  const CLASSIC = 'nav.tabnav-tabs, .gh-header, .pr-toolbar, .js-reviews-container, #review-changes-modal, .js-discussion, .js-check-suites-sidebar';
  const known: [string, () => number][] = [
    ['tab strip', () => A.tabs.find().elements.length],
    ['diff', () => (A.pageKind() === 'unknown' ? 0 : 1)],
    ['comments', () => A.comments.all().length],
    ['submit button', () => A.submit.find().elements.length],
    ['submit dialog', () => A.submit.dialog().elements.length],
    ['file headers', () => A.files.find().elements.length],
    ['checks list', () => A.checks.find().elements.length],
    ['reviewers', () => A.reviewers.find().elements.length],
    ['description', () => A.description.find().elements.length]
  ];
  L.recognised = () => (known.find(([, count]) => count() > 0) || [''])[0]!;

  let since = Date.now(), at = '';
  const waited = () => {
    if (at !== location.pathname) { at = location.pathname; since = Date.now(); }
    return Date.now() - since;
  };
  L.left = () => Math.max(0, PRR.config.graceMs - waited());

  L.kind = function () {
    if (!PULL.test(location.pathname)) return 'none';
    const strip = A.tabs.find().elements[0];
    const preview = strip ? A.tabs.preview(strip) : false;
    // people who turned the Overview preview on see its tab strip on every tab, but their Files changed page is the usual one
    if (preview && !FILES.test(location.pathname)) return 'preview';
    const diff = A.pageKind();
    if (diff !== 'unknown') return diff;
    if (!L.recognised()) return L.left() > 0 ? 'loading' : 'unknown';
    if (document.querySelector(CLASSIC)) return 'classic';
    return CHANGES.test(location.pathname) ? 'react' : 'classic';
  };
})(self.PRR);
