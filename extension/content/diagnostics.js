// Copy page diagnostics: what this page looks like to the anchors, as JSON to paste back
// Outlines only, never text, names, paths or code; no model call, no network, nothing written
// Run it from the toolbar popup, or in DevTools with the extension's context chosen: await PRR.diagnostics()
(function (PRR) {
  'use strict';
  if (PRR.diagnostics) return;
  const A = PRR.anchors;
  const SURFACES = ['submit', 'reviewers', 'checks', 'files', 'hunks', 'description', 'tabs'];
  const PROBE_WAIT_MS = 150;

  // sanitising: every string that leaves this file goes through one of these
  const digits = (s) => String(s).replace(/\d+/g, (m) => '<n' + m.length + '>');
  const KNOWN_ID = /^(?:discussion_r|r|diff-|issuecomment-|pullrequestreview-|review-thread-|thread-|pending-|partial-|discussion_bucket|files_bucket|repo-content|js-|check-|checks-|commit-|files-)/;
  // known prefix stays; the rest becomes <n7> digits, <h64> a hash or <a5> a word of that length
  const idPattern = (id) => {
    if (!id) return '';
    const head = (String(id).match(KNOWN_ID) || [''])[0];
    const rest = String(id).slice(head.length).replace(/[0-9a-f]{7,}|\d+|[A-Za-z]+/g, (m) => (/^\d+$/.test(m) ? '<n' + m.length + '>' : /^[0-9a-f]{7,}$/.test(m) ? '<h' + m.length + '>' : '<a' + m.length + '>'));
    return (head + rest).slice(0, 60);
  };
  const REGION_TAGS = new Set(['nav', 'section', 'div', 'ul', 'aside', 'form', 'header', 'main', 'dialog', 'table']);
  const SAFE_BUTTON = /^(Submit|Add|Edit|Delete|Show|Hide|Close|Open|More|Copy|Reactions?|Review|Comment|Expand|Collapse|Viewed|Resolve|Reply|Start|Cancel)\b/;
  // a region tag's aria-label stays; on a link, image or avatar it can hold a name, so it is withheld
  const ariaText = (tag, label) => {
    const text = String(label).replace(/\s+/g, ' ').trim();
    if (!text) return '';
    const regionLabel = REGION_TAGS.has(tag);
    const buttonLabel = tag === 'button' && SAFE_BUTTON.test(text);
    const allowed = regionLabel || buttonLabel;
    // words only: the React page labels a diff table "Diff for: <path>" and a button "Expand all lines: <path>", and a path must not leave the page
    const plain = text.length <= 40 && /^[A-Za-z0-9 ,'()-]+$/.test(text);
    const keep = allowed && plain;
    return keep ? digits(text) : '<withheld>';
  };
  const classNames = (el) => {
    const out = [];
    const list = typeof el.className === 'string' ? el.className.split(/\s+/) : [];
    list.forEach((c) => {
      const module = c.match(/^([A-Z][A-Za-z0-9]+)__/);
      const plainWord = /^[a-z][a-z-]{2,30}$/.test(c) && !/^(?:user|author|login)/.test(c);
      if (module) out.push(module[1] + '__');
      else if (plainWord) out.push(c);
    });
    return Array.from(new Set(out)).slice(0, 3);
  };
  // one element as a short selector-like string: div[role=toolbar][aria=Reactions]#r<n7>.ReviewThreadContainer__
  const sig = (el) => {
    const notElement = !el || el.nodeType !== 1;
    if (notElement) return '';
    const tag = el.localName;
    const role = el.getAttribute('role');
    const testid = el.getAttribute('data-testid');
    const roleOk = role && /^[a-z]{2,20}$/.test(role);
    const testidOk = testid && /^[A-Za-z0-9_:. -]{1,50}$/.test(testid);
    let out = tag;
    if (roleOk) out += '[role=' + role + ']';
    if (testidOk) out += '[testid=' + digits(testid) + ']';
    const aria = el.getAttribute('aria-label');
    if (aria) out += '[aria=' + ariaText(tag, aria) + ']';
    if (el.id) out += '#' + idPattern(el.id);
    classNames(el).forEach((c) => { out += '.' + c; });
    return out;
  };
  // the element, three ancestors, up to six distinct child signatures with counts
  const outline = (el) => {
    if (!el) return null;
    const up = [];
    let p = el.parentElement;
    while (p) {
      if (up.length >= 3) break;
      up.push(sig(p));
      p = p.parentElement;
    }
    const kids = new Map();
    Array.from(el.children).forEach((k) => kids.set(sig(k), (kids.get(sig(k)) || 0) + 1));
    return { sig: sig(el), up, kids: Array.from(kids).slice(0, 6).map(([s, n]) => (n > 1 ? s + ' x' + n : s)) };
  };

  // the page
  const MARKERS = {
    classic: ['.js-discussion', '.js-timeline-item', '#partial-discussion-sidebar', 'nav.tabnav-tabs'].concat(A.files.markers, A.hunks.markers),
    react: ['[data-testid="review-thread"]', 'td[data-diff-cell]', '[class*="ReviewThreadContainer"]', '[class*="BodyHTMLContainer"]', '[data-testid="comment-header"]']
  };
  const present = (list) => list.filter((s) => { try { return !!document.querySelector(s); } catch (e) { return false; } });
  const flavourOf = (classic, react) => {
    const both = classic.length && react.length;
    if (both) return 'mixed';
    if (react.length) return 'react';
    return classic.length ? 'classic' : 'unknown';
  };
  function pageInfo() {
    const m = location.pathname.match(/^\/[^/]+\/[^/]+\/pull\/\d+(\/[^/]*)?/);
    const tail = m ? (m[1] || '').replace(/^\//, '') : null;
    const known = { '': 'pull-conversation', files: 'pull-files', changes: 'pull-changes', commits: 'pull-commits', checks: 'pull-checks' };
    const urlKind = tail === null ? 'not-a-pull-request' : (known[tail] || 'pull-other');
    const classic = present(MARKERS.classic), react = present(MARKERS.react);
    const mode = document.documentElement.getAttribute('data-color-mode');
    const login = document.querySelector('meta[name="user-login"]');
    const signedIn = login ? !!login.content : false;
    return { urlKind, flavour: flavourOf(classic, react), markers: { classic, react }, pageKind: A.pageKind ? A.pageKind() : '', layout: A.layout ? A.layout.kind() : '', colorMode: ['light', 'dark', 'auto'].includes(mode) ? mode : '', signedIn };
  }

  // surfaces
  const surface = (found, extra) => Object.assign({
    found: found.elements.length > 0, count: found.elements.length, by: found.by, fallback: found.fallback,
    tried: found.tried, first: outline(found.elements[0]), others: found.elements.slice(1, 4).map(sig)
  }, extra || {});

  const countOf = (selector, filter) => {
    let nodes = [];
    try { nodes = Array.from(document.querySelectorAll(selector)); } catch (e) { /* none */ }
    if (filter) nodes = nodes.filter(filter);
    return { selector, count: nodes.length, first: outline(nodes[0]) };
  };
  const leafText = (re) => Array.from(document.querySelectorAll('span, summary, small, div, button, a, strong')).filter((n) => {
    const leaf = !n.children.length;
    if (!leaf) return false;
    return re.test((n.textContent || '').replace(/\s+/g, ' ').trim());
  });

  const currentOf = (a) => {
    const named = a.getAttribute('aria-current') || a.getAttribute('aria-selected');
    if (named) return named;
    return a.classList.contains('selected') ? 'selected' : '';
  };
  function tabLinks(strip) {
    const known = { '': 'conversation', commits: 'commits', checks: 'checks', files: 'files', changes: 'files' };
    return A.tabs.links(strip).map((a) => {
      const label = (a.textContent || '').replace(/\d+/g, '').replace(/\s+/g, ' ').trim();
      const tail = ((a.getAttribute('href') || '').split(/[?#]/)[0].match(/\/pull\/\d+\/?([^/]*)$/) || [])[1];
      return { label: /^[A-Za-z ]{1,24}$/.test(label) ? label : '<other>', to: tail === undefined ? '<none>' : (known[tail] || '<other>'), current: currentOf(a) };
    });
  }

  function comments() {
    const pending = A.comments && A.comments.pendingLabels ? A.comments.pendingLabels() : leafText(/^Pending$/);
    const listAll = A.comments ? A.comments.all : null;
    return {
      newPage: {
        containerById: countOf('div[id^="r"]', (n) => /^r\d+$/.test(n.id)),
        markerNavigation: countOf('[data-marker-navigation-comment-id]'),
        reviewThread: countOf('div[data-testid="review-thread"]'),
        containerClass: countOf('[class*="ReviewThreadContainer"]'),
        header: countOf('div[data-testid="comment-header"]'),
        bodyContainer: countOf('div[class*="BodyHTMLContainer"] > div.markdown-body'),
        reactionsToolbar: countOf('div[role="toolbar"][aria-label="Reactions"]'),
        diffCell: countOf('td[data-diff-cell="text"][data-line-anchor]')
      },
      classic: {
        discussionId: countOf('[id^="discussion_r"]', (n) => /^discussion_r\d+$/.test(n.id)),
        rawField: countOf('.js-comment-container textarea, [id^="discussion_r"] textarea'),
        body: countOf('.js-comment-body')
      },
      pendingLabel: { count: pending.length, first: outline(pending[0]) },
      anchorsComments: listAll ? listAll().length : null
    };
  }

  // header toolbar of the new page: presence and outline of the "n / m viewed" counter and the counter pills
  function headerFacts() {
    const viewed = leafText(/^\d+ ?\/ ?\d+ viewed$/);
    const pills = Array.from(document.querySelectorAll('[class*="Counter"], .Counter')).slice(0, 12);
    return { viewed: { found: viewed.length > 0, looks: viewed.length ? 'n / m viewed' : '', first: outline(viewed[0]) }, counterPills: { count: pills.length, firsts: pills.slice(0, 3).map(sig) } };
  }

  // recorded only (U10), never used
  function mergeBox() {
    return ['.merge-pr', '#partial-pull-merging', '[data-testid="mergebox-partial"]', '[class*="MergeBox"]', 'section[aria-label*="erge"]'].map((s) => countOf(s));
  }

  // the throwaway element: one after each anchor, one inside, kept for PROBE_WAIT_MS so a re-render can remove it, then removed
  const kept = (node, parent) => node.isConnected && node.parentNode === parent;
  async function probeAll(found) {
    const made = [];
    try {
      found.forEach(([name, el]) => {
        const gone = !el || !el.isConnected;
        const voidTag = !gone && /^(img|input|br|hr|textarea)$/.test(el.localName);
        const skip = gone || voidTag;
        if (skip) { made.push({ name, skipped: true }); return; }
        const make = () => { const s = document.createElement('span'); s.hidden = true; s.setAttribute('data-prr-probe', '1'); return s; };
        const after = make(), inside = make();
        el.insertAdjacentElement('afterend', after);
        el.appendChild(inside);
        made.push({ name, el, after, inside, afterParent: el.parentNode });
      });
      await new Promise((resolve) => setTimeout(resolve, PROBE_WAIT_MS));
      return made.map((m) => {
        if (m.skipped) return { surface: m.name, tried: false };
        const afterStays = kept(m.after, m.afterParent) && m.after.previousElementSibling === m.el;
        return { surface: m.name, tried: true, after: { stayed: afterStays }, inside: { stayed: kept(m.inside, m.el) }, anchorKept: m.el.isConnected };
      });
    } finally {
      made.forEach((m) => { if (m.after) m.after.remove(); if (m.inside) m.inside.remove(); });
      document.querySelectorAll('[data-prr-probe]').forEach((n) => n.remove());
    }
  }

  function extras(name, mod, found) {
    const first = found.elements[0];
    if (name === 'submit') return { counter: (() => { const c = mod.counter(first); return { found: !!c, outline: outline(c) }; })(), dialog: surface(mod.dialog(), { note: 'found only while the dialog is open' }) };
    if (name === 'tabs') return { links: tabLinks(first), contentArea: outline(mod.content(first)) };
    if (name === 'reviewers') return { heading: outline(mod.heading()) };
    if (name === 'checks') return { rows: mod.rows(first).length, pane: surface(mod.pane()) };
    if (name === 'files') {
      const ids = Array.from(document.querySelectorAll('div[id^="diff-"]')).filter((n) => /^diff-[0-9a-f]{64}$/.test(n.id));
      return { headersWithAPath: found.elements.filter((h) => mod.pathOf(h)).length, diffContainers: ids.length, diffContainersWithoutHeader: ids.filter((n) => !found.elements.some((h) => n.contains(h))).length };
    }
    return {};
  }

  async function collect() {
    const report = {
      what: 'Page diagnostics from the AI PR review extension. Outlines only: no text, names, paths or code.',
      extension: { version: PRR.version, build: document.documentElement.dataset.prrBuild ?? 'dev', contract: PRR.contract ? PRR.contract.version : '', anchors: A.ANCHORS_VERSION, anchorModules: SURFACES.reduce((o, n) => { o[n] = A[n] ? A[n].version : 'missing'; return o; }, {}) },
      date: new Date().toISOString().slice(0, 10),
      page: pageInfo(),
      surfaces: {}
    };
    const tried = [];
    SURFACES.forEach((name) => {
      const mod = A[name];
      const usable = mod && mod.find;
      if (!usable) { report.surfaces[name] = { found: false, error: 'module missing' }; return; }
      const found = mod.find();
      report.surfaces[name] = surface(found, extras(name, mod, found));
      if (found.elements[0]) tried.push([name, found.elements[0]]);
    });
    report.comments = comments();
    report.header = headerFacts();
    report.mergeBox = mergeBox();
    report.probes = await probeAll(tried);
    return report;
  }

  // returns the report as text, prints it, copies it when the page allows
  PRR.diagnostics = async function () {
    const text = JSON.stringify(await collect(), null, 1);
    console.log(text);
    try { await navigator.clipboard.writeText(text); } catch (e) { /* needs a focused page; the text is returned anyway */ }
    return text;
  };
  PRR.diagnostics.collect = collect;

  // the toolbar popup asks the page in front for the text and copies it itself
  const canListen = chrome.runtime ? !!chrome.runtime.onMessage : false;
  if (canListen) {
    chrome.runtime.onMessage.addListener((msg, sender, reply) => {
      const asked = msg ? msg.type === 'diagnostics.collect' : false;
      const refused = !asked || sender.id !== chrome.runtime.id;
      if (refused) return false;
      collect().then((r) => reply({ ok: true, text: JSON.stringify(r, null, 1) })).catch((e) => reply({ ok: false, detail: String(e).slice(0, 200) }));
      return true;
    });
  }
})(self.PRR);
