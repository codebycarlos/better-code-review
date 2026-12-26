// Hides GitHub's Copilot controls, and finds GitHub's "Review in codespace" button for the Review tools menu.
// The rules are in tidy-github.css and apply from the first paint: data-prr-show-copilot on <html> lifts them.
// Loaded at document_start on every github.com page. The selectors are guesses about GitHub's page, and the only one read from a saved page
// is the codespace link and the copilot-code-chat partial.
declare var PRR_TIDY: { codespace(): HTMLElement | null; ready: Promise<void> };
(function (root: typeof globalThis) {
  'use strict';
  if (root.PRR_TIDY) return;
  const SHOW = 'data-prr-show-copilot', MARK = 'data-prr-copilot';
  // what people wrote and code is never touched
  const THEIRS = '.markdown-body, .comment-body, [data-testid="markdown-body"], .blob-code, .diff-text-cell, textarea, [contenteditable="true"]';
  const CONTROLS = 'button, a, [role^="menuitem"], summary';
  // controls with no telling attribute: the whole of their words must be one of these
  const WORDS = /^(ask copilot|(add|attach) (to|file to) copilot( chat)?|(explain|fix|review|summari[sz]e|generate|open|chat)( this)?( code| error)? with copilot|copilot review|copilot summary|request( a)? copilot review)$/i;
  let hide = true, inCodespaceMenu = true, seen: MutationObserver | null = null;

  function mark(node: Element) {
    const found = Array.from(node.querySelectorAll(CONTROLS));
    if (node.matches(CONTROLS)) found.push(node);
    const holder = node.closest(CONTROLS);
    if (holder) found.push(holder);
    found.forEach((control) => {
      const words = (control.textContent || '').replace(/\s+/g, ' ').trim();
      if (words.length > 40 || !WORDS.test(words) || control.closest(THEIRS)) return;
      (control.closest('li') || control).setAttribute(MARK, '');
    });
  }

  function apply() {
    const at = document.documentElement;
    at.toggleAttribute(SHOW, !hide);
    if (hide && !seen) {
      seen = new MutationObserver((changes) => changes.forEach((change) => {
        const node = change.type === 'characterData' ? change.target.parentElement : change.target as Element;
        if (change.type === 'childList') change.addedNodes.forEach((added) => { if (added instanceof Element) mark(added); else if (node) mark(node); });
        else if (node) mark(node);
      }));
      seen.observe(at, { childList: true, subtree: true, characterData: true });
      mark(at);
    }
    if (!hide && seen) {
      seen.disconnect();
      seen = null;
      document.querySelectorAll('[' + MARK + ']').forEach((node) => node.removeAttribute(MARK));
    }
  }

  async function read() {
    const [on, settings] = await Promise.all([root.PRR_SWITCH.read(), root.PRR_SETTINGS.read()]);
    hide = on && settings.hide_copilot;
    inCodespaceMenu = on && settings.codespace_menu;
    apply();
    if (root.PRR && root.PRR.block) root.PRR.block.redraw();
  }

  const codespace = () => (inCodespaceMenu ? document.querySelector<HTMLElement>('.js-reviews-container a[aria-label*="codespace" i], a[aria-label="Review this pull request in a codespace"]') : null);

  apply();
  root.PRR_TIDY = { codespace, ready: read() };
  root.PRR_SWITCH.watch(() => { read(); });
  root.PRR_SETTINGS.watch(() => { read(); });
})(self);
