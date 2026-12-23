// Where the extension's page-level buttons and the progress strip go. Each answers null when GitHub's own control is not found,
// and then nothing is drawn there.
(function (PRR) {
  'use strict';
  const H = (PRR.anchors.header = {});
  const one = (selector) => document.querySelector(selector);

  // { parent, before }: before may be null, for the end of parent.
  H.actions = function () {
    const react = one('button[class*="ReviewMenuButton"]');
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

  // the first file of Files changed, on both kinds of page
  const FILES = '.file[data-tagsearch-path], [id^="diff-"][role="region"]';
  H.firstFile = () => one(FILES);
  H.files = () => Array.from(document.querySelectorAll(FILES));
  H.file = (path) => H.files().find((n) =>
    n.getAttribute('data-tagsearch-path') === path || Array.from(n.querySelectorAll('h3, a')).some((h) => (h.textContent || '').replace(/[\u200e\u200f]/g, '').trim() === path));
  H.expander = (file) => file.querySelector('.js-details-target[aria-expanded="false"], button[aria-label^="Expand"]');
})(self.PRR);
