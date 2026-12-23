// The tab strip: Conversation, Commits, Checks, Files changed (U9). find() returns the strip; T.links(strip) its tabs.
// A strip counts only when it links to both /commits and /files, which tells it from the repository's own tabs.
(function (PRR) {
  'use strict';
  const T = (PRR.anchors.tabs = { version: '1' });
  // Tries each candidate in order. elements: the first that finds anything. by: its selector. fallback: the other selectors that also find something.
  const scan = (list) => {
    const tried = list.map(([by, fn]) => { let nodes = []; try { nodes = Array.from(fn()); } catch (e) { /* a bad selector finds nothing */ } return { by, nodes }; });
    const hit = tried.find((t) => t.nodes.length);
    return { elements: hit ? hit.nodes : [], by: hit ? hit.by : '', fallback: tried.filter((t) => t !== hit && t.nodes.length).map((t) => t.by), tried: tried.map((t) => ({ by: t.by, count: t.nodes.length })) };
  };

  const hrefOf = (a) => (a.getAttribute('href') || '').split(/[?#]/)[0];
  const isPullStrip = (n) => {
    const hrefs = Array.from(n.querySelectorAll('a[href]')).map(hrefOf);
    return /\/pull\/\d+\/commits$/m.test(hrefs.join('\n')) && /\/pull\/\d+\/(files|changes)$/m.test(hrefs.join('\n'));
  };
  const strips = (sel) => () => Array.from(document.querySelectorAll(sel)).filter(isPullStrip);

  T.candidates = [
    ['nav.tabnav-tabs', strips('nav.tabnav-tabs')],
    ['nav[aria-label="Pull request navigation"]', strips('nav[aria-label="Pull request navigation"]')],
    ['nav[aria-label="Pull request tabs"]', strips('nav[aria-label="Pull request tabs"]')],
    ['nav[aria-label]', strips('nav[aria-label]')],
    ['[role=tablist]', strips('[role="tablist"]')],
    ['nav, ul (any, with links to /commits and /files)', strips('nav, ul')]
  ];
  T.find = () => scan(T.candidates);
  // The element after the strip's container, which the page diagnostics outline.
  const endsItsParent = (box) => (box.nextElementSibling ? false : box.parentElement !== null);
  T.content = (strip) => {
    let box = strip;
    while (box) {
      if (!endsItsParent(box)) break;
      box = box.parentElement;
    }
    return box ? box.nextElementSibling : null;
  };

  // The strip's links in page order, the Conversation one and the one GitHub marks as the current page.
  T.links = (strip) => (strip ? Array.from(strip.querySelectorAll('a[href]')) : []);
  T.conversation = (strip) => T.links(strip).find((a) => /\/pull\/\d+$/.test(hrefOf(a))) || null;
  const marked = (a) => {
    const cur = a.getAttribute('aria-current');
    const current = cur ? cur !== 'false' : false;
    return current ? true : a.classList.contains('selected');
  };
  T.selected = (strip) => T.links(strip).find(marked) || null;
  // The React page is Primer's PageLayout, and the strip sits in the layout's header (header.prc-PageLayout-Header-*, seen signed in on 20 Dec 2026).
  const LAYOUT_HEADER = 'header[class*="PageLayout-Header"], header[data-component$="PageLayout.Header"]';
  // GitHub's preview pull request layout (the Conversation tab is named Overview, the strip is an UnderlineNav, the header is held to a narrower width).
  // Seen on 20 Dec 2026: nav[aria-label="Pull request"].prc-UnderlineNav-UnderlineWrapper-*, .constrainedHeader__* in the layout's header.
  T.preview = (strip) => {
    if (strip.matches('[class*="UnderlineNav-UnderlineWrapper"]')) return true;
    const header = strip.closest(LAYOUT_HEADER);
    const held = header ? header.querySelector('[class*="constrainedHeader"]') !== null : false;
    if (held) return true;
    const conv = T.conversation(strip);
    return conv ? /^\s*Overview\b/.test(conv.textContent) : false;
  };
})(self.PRR);
