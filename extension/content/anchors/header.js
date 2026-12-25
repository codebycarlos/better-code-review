// Where the extension's page-level buttons and the progress strip go. Each answers null when GitHub's own control is not found,
// and then nothing is drawn there.
(function (PRR) {
  'use strict';
  const H = (PRR.anchors.header = {});
  const one = (selector) => document.querySelector(selector);

  // { parent, before }: before may be null, for the end of parent.
  H.actions = function () {
    // Overview keeps a second Submit review in a bar that shows only on scroll: ours go in the header that is always there
    const overview = !!one('[class*="constrainedHeader"]') && !H.firstFile();
    const react = overview ? null : one('button[class*="ReviewMenuButton"]');
    if (react) return { parent: react.parentNode, before: react };
    const classic = one('button.js-reviews-toggle');
    if (classic) {
      const item = classic.closest('.diffbar-item') || classic.parentNode;
      return { parent: item.parentNode, before: item };
    }
    const group = Array.from(document.querySelectorAll('[data-component="PH_Actions"]')).find((n) => !n.closest('[class*="stickyHeader__"]'));
    if (!group) {
      const title = one('.gh-header-show .gh-header-actions');
      return title ? { parent: title, before: null } : null;
    }
    let code = Array.from(group.querySelectorAll('button')).find((b) => (b.textContent || '').trim() === 'Code') || null;
    while (code && code.parentNode !== group) code = code.parentNode;
    return { parent: group, before: code };
  };

  // the bar GitHub keeps at the top of Files changed, or null
  H.stickyBar = () => {
    const slot = H.actions();
    return slot ? slot.parent.closest('section[class*="stickyHeader__"], .pr-toolbar') : null;
  };
  // where the progress strip goes: before the list of files, so that the list's own spacing is not part of it
  H.stripPlace = () => {
    const before = one('[data-testid="progressive-diffs-list"]') || H.firstFile();
    return before ? { parent: before.parentNode, before } : null;
  };

  // the first file of Files changed, on both kinds of page
  const FILES = '.file[data-tagsearch-path], [id^="diff-"][role="region"]';
  H.firstFile = () => one(FILES);
  H.files = () => Array.from(document.querySelectorAll(FILES));
  const bare = (node) => (node.textContent || '').replace(/[\u200e\u200f]/g, '').trim();
  H.fileName = (file) => file.getAttribute('data-tagsearch-path') || bare(file.querySelector('h3') || {});
  // Path -> the first file that states it. Reads every file once: build it once to look up many paths.
  H.fileIndex = () => {
    const index = new Map();
    H.files().forEach((n) => [n.getAttribute('data-tagsearch-path'), ...Array.from(n.querySelectorAll('h3, a'), bare)]
      .forEach((name) => { if (name && !index.has(name)) index.set(name, n); }));
    return index;
  };
  H.file = (path) => H.fileIndex().get(path);
  // the control that opens a closed file, never the one that expands every line of an open one
  const named = (button) => button.getAttribute('aria-label') || (document.getElementById(button.getAttribute('aria-labelledby') || '') || {}).textContent || '';
  H.expander = (file) => file.querySelector('.js-details-target[aria-expanded="false"]') || Array.from(file.querySelectorAll('button')).find((b) => named(b).trim() === 'Expand file') || null;
  H.loader = (file) => Array.from(file.querySelectorAll('button')).find((b) => /^load diff$/i.test((b.textContent || '').trim())) || null;
  H.fileHeader = (node) => {
    const file = node.closest(FILES);
    return file ? file.querySelector('[class*="diffHeaderWrapper__"], .file-header') : null;
  };
  H.inFile = (node) => !!node.closest(FILES);
  // the sticky headers of the files, as one selector for a style rule
  H.fileHeads = ':is(.file-header, [class*="diffHeaderWrapper__"])';

  // true when an open file has its lines on the page, so a comment missing from it is hidden and not still to load
  H.linesDrawn = (file) => !!file.querySelector('td[data-diff-cell], td.blob-code, td.blob-num, [class*="diffLineRow"]');

  // the Resolve or Unresolve button that was clicked, by its icon's name or its own words, or null
  H.resolveButton = (node) => {
    const button = node && node.closest ? node.closest('button') : null;
    const name = button && (named(button).trim() || (button.textContent || '').trim());
    return name && /^(un)?resolve( conversation)?$/i.test(name) ? button : null;
  };

  // where GitHub's own Files changed tab goes
  H.filesLink = (ctx) => {
    const base = '/' + ctx.owner + '/' + ctx.repo + '/pull/' + ctx.pr;
    const tab = Array.from(document.querySelectorAll('a[href]')).find((a) => [base + '/files', base + '/changes'].includes(a.getAttribute('href')));
    return tab ? tab.getAttribute('href') : base + '/files';
  };
})(self.PRR);
