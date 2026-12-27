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
  const CONTROLS = 'button, a, [role^="menuitem"], [role="button"], summary';
  // controls with no telling attribute: the whole of their words must be one of these
  const WORDS = /^(ask copilot|(add|attach) (to|file to) copilot( chat)?|(explain|fix|review|summari[sz]e|generate|open|chat)( this)?( code| error)? with copilot|copilot review|copilot summary|request( a)? copilot review)$/i;
  let hide = true, inCodespaceMenu = true, seen: MutationObserver | null = null;
  self.PRR_SWITCH.onGone(() => { if (seen) seen.disconnect(); });

  // React's icon buttons are named by a tooltip beside them (aria-labelledby, or <tool-tip for>), which CSS cannot follow
  const NAMED = /^((ask|open|close|toggle|show|hide|start|chat with|attach|add|request|explain|fix|review|summari[sz]e|generate)\b.*\bcopilot\b|copilot (panel|chat|review|summary)\b)/i;
  const TOOLTIP = 'tool-tip, [role="tooltip"], [class*="Tooltip"]';
  const text = (node: Node) => (node.textContent || '').replace(/\s+/g, ' ').trim();
  function tips(control: Element) {
    const ids = (control.getAttribute('aria-labelledby') || '').split(/\s+/).filter(Boolean);
    const found = ids.map((id) => document.getElementById(id)).filter(Boolean) as Element[];
    if (control.id) found.push(...Array.from(document.querySelectorAll('tool-tip[for="' + CSS.escape(control.id) + '"]')));
    return found;
  }

  function hideOne(control: Element) {
    const labels = tips(control);
    const words = text(control), name = (control.getAttribute('aria-label') || labels.map(text).join(' ')).trim();
    // the icon alone on a button, never a link: a comment's author is a link
    const icon = !words && control.matches('button, summary, [role="button"]') && !!control.querySelector('.octicon-copilot');
    if (!icon && !(words.length <= 40 && WORDS.test(words)) && !(name.length <= 60 && NAMED.test(name))) return;
    if (control.closest(THEIRS)) return;
    let gone = control.closest('li') || control;
    // a wrapper holding nothing else would still take its gap in the toolbar
    const up = gone.parentElement;
    if (gone === control && up && up.matches('div, span') && !Array.from(up.childNodes).some((n) => n.nodeType === 3 && text(n))
      && Array.from(up.children).every((n) => n === control || n.matches(TOOLTIP))) gone = up;
    [gone, ...labels.filter((n) => n.matches(TOOLTIP))].forEach((n) => n.setAttribute(MARK, ''));
  }

  function mark(node: Element) {
    const found = Array.from(node.querySelectorAll(CONTROLS));
    if (node.matches(CONTROLS)) found.push(node);
    const holder = node.closest(CONTROLS);
    if (holder) found.push(holder);
    // a tooltip that arrives after its button
    const tip = node.closest(TOOLTIP);
    if (tip) {
      if (tip.id) found.push(...Array.from(document.querySelectorAll('[aria-labelledby~="' + CSS.escape(tip.id) + '"]')));
      const target = tip.getAttribute('for') && document.getElementById(tip.getAttribute('for')!);
      if (target) found.push(target);
    }
    found.forEach(hideOne);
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
      seen.observe(at, { childList: true, subtree: true, characterData: true, attributeFilter: ['aria-label', 'aria-labelledby'] });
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

  const named = () => Array.from(document.querySelectorAll<HTMLElement>('a[aria-labelledby]')).find((a) => /^Review this pull request in a codespace/i.test(tips(a).map(text).join(' ')));
  function codespace() {
    if (!inCodespaceMenu) return null;
    const theirs = document.querySelector<HTMLElement>('.js-reviews-container a[aria-label*="codespace" i], a[aria-label="Review this pull request in a codespace"]') || named();
    if (theirs) theirs.setAttribute('data-prr-theirs-codespace', '');
    return theirs || null;
  }

  apply();
  root.PRR_TIDY = { codespace, ready: read() };
  root.PRR_SWITCH.watch(() => { read(); });
  root.PRR_SETTINGS.watch(() => { read(); });
})(self);
