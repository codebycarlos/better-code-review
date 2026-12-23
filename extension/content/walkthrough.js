// The Walkthrough block under the pull request's description on the Conversation page.
// <html data-prr-walkthrough-state> is shown, empty, no-review, no-anchor, idle or off.
(function (PRR) {
  'use strict';
  if (PRR.walkthrough) return;
  const A = PRR.anchors;
  const html = document.documentElement;
  const UI = (self.PRRUI = self.PRRUI || {});
  const CONVERSATION = /^\/([^/]+)\/([^/]+)\/pull\/(\d+)\/?$/;
  const PART_MESSAGE = PRR.contract.message.PART;
  const ROW_OP = PRR.contract.message.ROW_OP;
  const KEEP_MS = 20000;
  const mounted = { key: '', host: null, view: null };
  let cache = { key: '', at: 0 };
  let running = false, again = false;
  PRR.walkthrough = { host: () => mounted.host };

  function stamp(state, detail) {
    html.dataset.prrWalkthroughState = state;
    if (detail) html.dataset.prrWalkthroughDetail = String(detail).slice(0, 200);
    else delete html.dataset.prrWalkthroughDetail;
  }

  async function ask(message) {
    const failure = { ok: false, state: 'host-error' };
    try {
      return (await chrome.runtime.sendMessage(Object.assign({ v: PRR.contract.version }, message))) ?? failure;
    } catch (e) { return failure; }
  }

  const sha256 = async (text) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))).map((b) => b.toString(16).padStart(2, '0')).join('');

  // the head commit this page shows: the files page's stamp, else the newest commit link
  function pageHead() {
    const own = A.head();
    if (own) return own;
    const links = Array.from(document.querySelectorAll('a[href*="/commits/"], a[href*="/commit/"]'));
    const shas = links.map((a) => (a.getAttribute('href').match(/\/commits?\/([0-9a-f]{40})/) ?? [])[1]).filter(Boolean);
    return shas.length ? shas[shas.length - 1] : '';
  }

  async function anchorsOf(part) {
    const paths = new Set();
    const list = (v) => (Array.isArray(v) ? v : []);
    const rows = list(part.reading).concat(list(part.surprises)).filter(Boolean);
    rows.forEach((r) => { if (typeof r.path === 'string') paths.add(r.path); });
    list(part.untested).forEach((p) => { if (typeof p === 'string') paths.add(p); });
    paths.delete('');
    const found = {};
    for (const path of paths) found[path] = await sha256(path);
    return found;
  }

  async function load(page, key) {
    const loaded = await ask({ type: PRR.contract.message.LOAD, owner: page.owner, repo: page.repo, pr: page.pr, head: pageHead() });
    if (!loaded.ok) return { failed: loaded.state };
    const reply = await ask({ type: PART_MESSAGE, review_id: loaded.review.id, part: 'walkthrough', offset: 0 });
    if (!reply.ok) return { failed: reply.state };
    const anchors = await anchorsOf(reply.data);
    return { key, at: Date.now(), part: reply.data, reviewHead: String(reply.review.head_sha ?? ''), detailed: true, anchors };
  }

  function isEmpty(part) {
    const count = (list) => (Array.isArray(list) ? list.length : 0);
    const criteria = count(Object(part.detailed).criteria);
    const lists = ['reading', 'chapters', 'changes', 'surprises', 'untested', 'declined', 'unplaced'].map((name) => count(part[name]));
    const items = lists.reduce((sum, n) => sum + n, criteria);
    return part.story ? false : items === 0;
  }

  function unplacedOf(part) {
    const rows = Array.isArray(part.unplaced) ? part.unplaced.filter(Boolean) : [];
    return rows.map((f) => ({ word: PRR.decorate ? PRR.decorate.severity(f) : '', headline: String(f.headline ?? '') }));
  }

  function remove() {
    if (mounted.view) mounted.view.destroy();
    if (mounted.host) mounted.host.remove();
    mounted.key = '';
    mounted.host = null;
    mounted.view = null;
  }

  // the block sits after the box that holds the description, never inside it
  function outerOf(node) {
    const wrapper = node.closest('.timeline-comment-group, .TimelineItem, [data-testid="issue-viewer-container"]');
    return wrapper ?? node;
  }

  function place(anchor) {
    const outer = outerOf(anchor);
    // GitHub pulls the description box left of its column with a negative margin (16px, seen signed in). The block gets the
    // same margin, and its left edge then lines up with the box above it.
    const pull = getComputedStyle(outer).marginLeft;
    mounted.host.style.marginLeft = /^-\d/.test(pull) ? pull : '';
    const sits = outer.nextElementSibling === mounted.host;
    if (!sits) outer.after(mounted.host);
  }

  function view(page, key, data) {
    if (key !== mounted.key) {
      remove();
      mounted.key = key;
      mounted.host = PRR.el('div', 'prr-wt-host');
      // closed: the block holds review text that is not posted yet, and a script of the page must not read it
      const shadow = mounted.host.attachShadow({ mode: PRR.config.shadowMode });
      const filesUrl = '/' + page.owner + '/' + page.repo + '/pull/' + page.pr + '/files';
      mounted.view = UI.walkthrough.mount(shadow, { filesUrl });
    }
    mounted.view.update({ part: data.part, reviewHead: data.reviewHead, pageHead: pageHead(), detailed: data.detailed, anchors: data.anchors, unplaced: unplacedOf(data.part) });
  }

  async function apply() {
    if (running) { again = true; return; }
    running = true;
    try {
      const match = PRR.isOff() ? null : CONVERSATION.exec(location.pathname);
      if (!match) { remove(); stamp('idle'); return; }
      const page = { owner: match[1], repo: match[2], pr: match[3] };
      const key = page.owner + '/' + page.repo + '#' + page.pr;
      const found = A.description.find();
      if (!found.elements.length) { remove(); stamp('no-anchor', found.tried.map((t) => t.count + ' ' + t.by).join('; ')); return; }
      if (!UI.walkthrough) { stamp('off', 'The walkthrough is not loaded.'); return; }
      const fresh = cache.key === key ? Date.now() - cache.at < KEEP_MS : false;
      if (!fresh) {
        const got = await load(page, key);
        if (got.failed) { remove(); stamp(got.failed === 'no-review' ? 'no-review' : 'off', got.failed); return; }
        cache = got;
      }
      if (isEmpty(cache.part)) { remove(); stamp('empty'); return; }
      view(page, key, cache);
      place(found.elements[0]);
      stamp('shown');
    } catch (e) {
      stamp('off', String(e));
    } finally {
      running = false;
      if (again) { again = false; schedule(); }
    }
  }

  const schedule = () => PRR.loop.schedule();
  PRR.loop.register('walkthrough', apply, { surfaces: ['walkthrough'], stamp: 'prrWalkthrough' });
})(self.PRR);
