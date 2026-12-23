// The review bar's anchors on Files changed, which only read the page and never click a Viewed control.
(function (PRR) {
  'use strict';
  const A = PRR.anchors, F = A.files;
  const B = (A.bar = { version: '1' });
  const scan = (list) => {
    const tried = list.map(([by, fn]) => { let nodes = []; try { nodes = Array.from(fn()); } catch (e) { /* a bad selector finds nothing */ } return { by, nodes }; });
    const hit = tried.find((t) => t.nodes.length);
    return { elements: hit ? hit.nodes : [], by: hit ? hit.by : '', fallback: tried.filter((t) => t !== hit).filter((t) => t.nodes.length).map((t) => t.by), tried: tried.map((t) => ({ by: t.by, count: t.nodes.length })) };
  };
  const all = (sel) => () => document.querySelectorAll(sel);
  const first = (sel) => () => { const node = document.querySelector(sel); return node ? [node] : []; };

  // The bar goes before the list that holds every file's diff, as its previous sibling.
  const ENTRY = '[class*="diffEntry"], copilot-diff-entry, [id^="diff-"]';
  B.candidates = [
    ['[data-testid="progressive-diffs-list"]', first('[data-testid="progressive-diffs-list"]')],
    ['.js-diff-progressive-container', first('.js-diff-progressive-container')],
    ['the first file header\'s entry', () => { const header = F.find().elements[0]; const entry = header ? header.closest(ENTRY) : null; return entry ? [entry] : []; }]
  ];
  B.find = () => scan(B.candidates);

  const VIEWED = [
    'button[aria-pressed][aria-label="Viewed"], button[aria-pressed][aria-label="Not Viewed"]',
    'button[aria-pressed][data-telemetry-action$="toggle_viewed"]',
    'input.js-reviewed-checkbox',
    'input[type="checkbox"][name="viewed"]'
  ];
  const inHeader = (sel) => () => F.find().elements.map((header) => header.querySelector(sel)).filter(Boolean);
  B.viewedCandidates = VIEWED.map((sel) => [sel, inHeader(sel)]);
  B.viewedControls = () => scan(B.viewedCandidates);
  B.viewedOf = (header) => VIEWED.map((sel) => header.querySelector(sel)).find(Boolean) ?? null;
  B.isViewed = (control) => (control.matches('input') ? control.checked === true : control.getAttribute('aria-pressed') === 'true');

  // GitHub's own "n / m viewed" in the toolbar, whose total tells a page that has drawn every header from one that has not.
  B.countCandidates = [
    ['[class*="ProgressContainer"]:has([class*="FilesCountText"])', all('[class*="ProgressContainer"]:has([class*="FilesCountText"])')],
    ['.js-review-count', all('.js-review-count')]
  ];
  B.count = () => scan(B.countCandidates);
  B.counts = () => {
    const node = B.count().elements[0];
    const m = node ? node.textContent.match(/(\d+)\s*\/\s*(\d+)/) : null;
    return m ? { viewed: Number(m[1]), total: Number(m[2]) } : null;
  };

  B.dataCandidates = [
    ['script[data-target="react-app.embeddedData"]', all('script[data-target="react-app.embeddedData"]')]
  ];
  B.data = () => scan(B.dataCandidates);
  const SHA = /^[0-9a-f]{40}$/;
  const sha = (value) => { const text = typeof value === 'string' ? value : ''; return SHA.test(text) ? text : ''; };
  let read = { node: null, size: -1, page: null };
  function embedded(node) {
    const text = node.textContent ?? '';
    const seen = read.node === node ? read.size === text.length : false;
    if (seen) return read.page;
    let page = null;
    try {
      const route = JSON.parse(text).payload.pullRequestsChangesRoute;
      const range = route.comparison.fullDiff;
      const commits = (Array.isArray(route.commits) ? route.commits : []).map((c) => sha(Object(c).oid)).filter(Boolean);
      const files = Array.isArray(route.diffSummaries) ? route.diffSummaries.length : 0;
      if (sha(range.headOid)) page = { head: range.headOid, base: sha(range.baseOid), commits, files };
    } catch (e) { /* another page's data, or none */ }
    read = { node, size: text.length, page };
    return page;
  }
  // {head, base, commits (oldest first), files}, where an empty value means the page does not say.
  B.page = () => {
    const node = B.data().elements[0];
    const own = node ? embedded(node) : null;
    return own ?? { head: A.head(), base: '', commits: [], files: 0 };
  };

  B.preview = () => { const strip = A.tabs.find().elements[0]; return strip ? A.tabs.preview(strip) : false; };

  B.boxOf = (header) => header.closest('[id^="diff-"]') ?? header;
  B.linkOf = (header) => header.querySelector('a[href^="#diff-"]') ?? header.querySelector('a[title]');
})(self.PRR);
