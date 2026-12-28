// Hides GitHub's Copilot controls, and finds GitHub's "Review in codespace" button for the Review tools menu.
// The rules are in tidy-github.css and apply from the first paint: data-prr-show-copilot on <html> lifts them.
// Loaded at document_start on every github.com page. The selectors are guesses about GitHub's page, and the only one read from a saved page
// is the codespace link and the copilot-code-chat partial.
// It also lays GitHub's Files changed bar out as one 52px row (the second half of tidy-github.css). fit() writes what has given way for want
// of room in data-prr-bar on <html>, and a reload writes the same words before the first paint, so nothing in the bar moves.
interface PrrBarParts {
  // the progress tracker's size, and Review tools as an icon
  size(name: PrrTrackerSize): void;
  tools(icon: boolean): void;
  // the tracker shows the viewed files, so GitHub's own count goes
  files: boolean;
}
declare var PRR_TIDY: {
  codespace(): HTMLElement | null;
  fit(bar: HTMLElement, parts: PrrBarParts): void;
  unfit(): void;
  holding(): boolean;
  settle(): void;
  ready: Promise<void>;
};
(function (root: typeof globalThis) {
  'use strict';
  if (root.PRR_TIDY) return;
  const SHOW = 'data-prr-show-copilot', MARK = 'data-prr-copilot';
  // what people wrote and code is never touched
  const THEIRS = '.markdown-body, .markdown-title, .comment-body, .commit-desc, [data-testid="markdown-body"], .blob-code, .diff-text-cell, textarea, [contenteditable="true"]';
  // the Copilot button beside search in GitHub's top bar stays
  const TOP_BAR = 'header[class*="GlobalNav"], header.AppHeader';
  const CONTROLS = 'button, a, [role^="menuitem"], [role="button"], summary';
  // controls with no telling attribute: the whole of their words must be one of these
  const WORDS = /^(ask copilot|explain error|ask( copilot)? about this diff|(add|attach) (to|file to) copilot( chat)?|(explain|fix|review|summari[sz]e|generate|open|chat)( this)?( code| error)? with copilot|copilot review|copilot summary|request( a)? copilot review)$/i;
  let hide = true, inCodespaceMenu = true, seen: MutationObserver | null = null;
  self.PRR_SWITCH.onGone(() => { if (seen) seen.disconnect(); });

  // React's icon buttons are named by a tooltip beside them (aria-labelledby, or <tool-tip for>), which CSS cannot follow
  // whole phrases from the start: a commit title, file name or branch name in a label must not match
  const NAMED = /^(ask( copilot)? about this diff|ask copilot( about .+)?|(open|close|toggle|show|hide) copilot( chat| panel)?|start a? ?chat with copilot|chat with copilot|(add|attach)( file)? to copilot( chat)?|request( a)? (copilot review|review from copilot)|(explain|fix|review|summari[sz]e|generate|open)( this)?( code| error| file| line)? with copilot|copilot (panel|chat|review|summary))$/i;
  const TOOLTIP = 'tool-tip, [role="tooltip"], [class*="Tooltip"]';
  const text = (node: Node) => (node.textContent || '').replace(/\s+/g, ' ').trim();
  function tips(control: Element) {
    const ids = (control.getAttribute('aria-labelledby') || '').split(/\s+/).filter(Boolean);
    const found = ids.map((id) => document.getElementById(id)).filter(Boolean) as Element[];
    if (control.id) found.push(...(tipsByFor().get(control.id) || []));
    // named both ways, a tooltip still counts once
    return Array.from(new Set(found));
  }
  // one look through the page for each batch of changes, not one for each control
  let byFor: Map<string, Element[]> | null = null;
  function tipsByFor() {
    if (byFor) return byFor;
    byFor = new Map();
    for (const tip of Array.from(document.querySelectorAll('tool-tip[for]'))) {
      const id = tip.getAttribute('for')!;
      byFor.set(id, (byFor.get(id) || []).concat(tip));
    }
    return byFor;
  }

  function hideOne(control: Element) {
    const labels = tips(control);
    const words = text(control), name = (control.getAttribute('aria-label') || labels.map(text).join(' ')).trim();
    // the icon alone on a button, never a link: a comment's author is a link
    const icon = !words && control.matches('button, summary, [role="button"]') && !!control.querySelector('.octicon-copilot');
    if (!icon && !(words.length <= 40 && WORDS.test(words)) && !(name.length <= 60 && NAMED.test(name))) return;
    if (control.closest(THEIRS) || control.closest(TOP_BAR)) return;
    // a list row goes with its control only in a menu: anywhere else the row is somebody's content
    const li = control.closest('li');
    let gone = li && li.closest('[role="menu"], [role="listbox"], details-menu') ? li : control;
    // a wrapper holding nothing else would still take its gap in the toolbar
    const up = gone.parentElement;
    if (gone === control && up && up.matches('div, span') && !Array.from(up.childNodes).some((n) => n.nodeType === 3 && text(n))
      && Array.from(up.children).every((n) => n === control || n.matches(TOOLTIP))) gone = up;
    [gone, ...labels.filter((n) => n.matches(TOOLTIP))].forEach((n) => n.setAttribute(MARK, ''));
  }

  // the control a change sits in, and the control a tooltip names
  function around(node: Element) {
    const found: Element[] = [];
    const holder = node.closest(CONTROLS);
    if (holder) found.push(holder);
    // a tooltip that arrives after its button
    const tip = node.closest(TOOLTIP);
    if (tip) {
      if (tip.id) found.push(...Array.from(document.querySelectorAll('[aria-labelledby~="' + CSS.escape(tip.id) + '"]')));
      const target = tip.getAttribute('for') && document.getElementById(tip.getAttribute('for')!);
      if (target) found.push(target);
    }
    return found;
  }

  // `added` are new or relabelled elements, searched all through; `touched` had words change, so only what is around them is read
  const added = new Set<Element>(), touched = new Set<Element>();
  let frame = 0;
  function flush() {
    frame = 0;
    byFor = null;
    const found = new Set<Element>();
    for (const node of added) {
      // diffs and what people wrote arrive in bulk and hold nothing of GitHub's to hide
      if (!node.isConnected || node.closest(THEIRS)) continue;
      node.querySelectorAll(CONTROLS).forEach((n) => found.add(n));
      if (node.matches(CONTROLS)) found.add(node);
      around(node).forEach((n) => found.add(n));
    }
    for (const node of touched) if (node.isConnected && !node.closest(THEIRS)) around(node).forEach((n) => found.add(n));
    added.clear();
    touched.clear();
    found.forEach(hideOne);
    byFor = null;
  }
  function take(changes: MutationRecord[]) {
    for (const change of changes) {
      const target = change.type === 'characterData' ? change.target.parentElement : change.target as Element;
      if (change.type === 'attributes') added.add(target!);
      else if (change.type === 'characterData') { if (target) touched.add(target); } else {
        change.addedNodes.forEach((n) => { if (n instanceof Element) added.add(n); else if (target) touched.add(target); });
      }
    }
    if (!frame && (added.size || touched.size)) frame = requestAnimationFrame(flush);
  }

  function apply() {
    const at = document.documentElement;
    at.toggleAttribute(SHOW, !hide);
    if (hide && !seen) {
      seen = new MutationObserver(take);
      seen.observe(at, { childList: true, subtree: true, characterData: true, attributeFilter: ['aria-label', 'aria-labelledby'] });
      added.add(at);
      flush();
    }
    if (!hide && seen) {
      seen.disconnect();
      seen = null;
      cancelAnimationFrame(frame);
      frame = 0;
      added.clear();
      touched.clear();
      document.querySelectorAll('[' + MARK + ']').forEach((node) => node.removeAttribute(MARK));
    }
  }

  async function read() {
    const [on, settings] = await Promise.all([root.PRR_SWITCH.read(), root.PRR_SETTINGS.read()]);
    hide = on && settings.hide_copilot;
    inCodespaceMenu = on && settings.codespace_menu;
    if (!on) unfit();
    if (!inCodespaceMenu) page.removeAttribute(BOOT);
    apply();
    if (root.PRR && root.PRR.block) root.PRR.block.redraw();
  }

  const named = () => Array.from(document.querySelectorAll<HTMLElement>('a[aria-labelledby]')).find((a) => /^Review this pull request in a codespace/i.test(tips(a).map(text).join(' ')));
  function codespace() {
    byFor = null;
    if (!inCodespaceMenu) return null;
    const theirs = document.querySelector<HTMLElement>('.js-reviews-container a[aria-label*="codespace" i], a[aria-label="Review this pull request in a codespace"]') || named();
    if (theirs) theirs.setAttribute('data-prr-theirs-codespace', '');
    return theirs || null;
  }

  // ---- GitHub's bar as one row

  const page = document.documentElement, BAR = 'data-prr-bar', BOOT = 'data-prr-boot', KEPT = 'prr.bar', HOLD_MS = 4000;
  // What gives way, in order, until the row fits. gear: GitHub's view controls go into one menu. A name of the tracker's is its next size.
  // bare: the count goes over the cells in place of the word, and the toggle is its icons. wrap: narrower than any one row, so the last parts go below. Below 504px the review button also reads "Review", which the stylesheet does.
  const STEPS = ['close', 'gear', 'snug', 'tools', 'count', 'mid', 'small', 'slim', 'tight', 'mini', 'bare', 'wrap'];
  const SIZES = ['close', 'mid', 'small', 'tight', 'mini', 'bare'];
  // GitHub's view controls: on the classic page, and the first group of the newer page's bar where it has one
  const VIEW = '.pr-toolbar .diffbar > .flex-auto > .d-flex, section[class*="stickyHeader__"] > :first-child:not(:has(button[class*="ReviewMenuButton"]))';
  const REVIEW = 'button.js-reviews-toggle, button[class*="ReviewMenuButton"]';
  let level = 0, fitted = false, measured = '';

  // The stylesheet knows the view controls, and the parts of the bar, by these marks. GitHub draws its bar again now and then, and
  // the marks have to be there before that is painted.
  const VIEWED = 'data-prr-view', PART = 'data-prr-part', NAME = 'data-prr-name';
  const NAMES: Record<string, string> = { review: '[class*="ReviewMenuButton"]', full: '[class*="submitTextFull__"]', short: '[class*="submitTextShort__"]',
    viewed: '[class*="hide-viewed-progress"], [class*="file-controls-divider__"]' };
  const BARS = 'section[class*="stickyHeader__"], .pr-toolbar .pr-review-tools';
  let bars: Element[] = [];
  let view: Element | null = null;
  function markView() {
    if (view && view.isConnected && view.matches(VIEW)) return view;
    if (view) view.removeAttribute(VIEWED);
    view = document.querySelector(VIEW);
    if (view) view.setAttribute(VIEWED, '');
    return view;
  }
  function markParts() {
    const view = markView();
    if (!bars.length || bars.some((bar) => !bar.isConnected)) bars = Array.from(document.querySelectorAll(BARS));
    const parts = [...bars.flatMap((bar) => Array.from(bar.children)),
      ...(view ? [...Array.from(view.children).filter((n) => !n.matches('.prr-view-gear')), ...view.querySelectorAll('details > :not(summary)')] : [])];
    parts.forEach((part) => { if (!part.hasAttribute(PART)) part.setAttribute(PART, ''); });
    const name = (node: Element, as: string) => { if (node.getAttribute(NAME) !== as) node.setAttribute(NAME, as); };
    bars.filter((bar) => bar.localName === 'section').forEach((bar) => {
      name(bar, 'bar');
      Object.entries(NAMES).forEach(([as, those]) => bar.querySelectorAll(those).forEach((node) => name(node, as)));
    });
  }
  const redrawn = new MutationObserver(markParts);
  function followView() { markParts(); redrawn.observe(page, { childList: true, subtree: true }); }

  function fit(bar: HTMLElement, parts: PrrBarParts) {
    const review = bar.querySelector(REVIEW);
    if (!review) return;
    const row = bar.querySelector(':scope > .diffbar') || bar;
    const apply = (to: number) => {
      level = to;
      const gone = STEPS.slice(0, level);
      const words = (parts.files ? ['files', ...gone] : gone).join(' ');
      if (page.getAttribute(BAR) !== words) page.setAttribute(BAR, words);
      parts.size((SIZES.filter((name) => gone.includes(name)).pop() || 'full') as PrrTrackerSize);
      parts.tools(gone.includes('tools'));
      drawGear();
      if (gear) gear.button.querySelector<SVGElement>('svg:last-child')!.style.display = gone.includes('mini') ? 'none' : '';
    };
    // the review button is last, and nothing in the row shrinks or wraps
    const over = () => review.getBoundingClientRect().right > row.getBoundingClientRect().right - parseFloat(getComputedStyle(row).paddingRight) + 0.5;
    const focused = document.activeElement, wasGear = !!gear && focused === gear.host;
    // the row and what is in it, as wide as they are now: while they are as the last fit left them, no other step fits better
    const widths = () => JSON.stringify([page.getAttribute(BAR), innerWidth, [row, ...row.querySelectorAll('*')].filter((n) => !n.closest('.prr-view-gear, details > :not(summary), [popover]')).map((n) => Math.round(n.getBoundingClientRect().width * 10) / 10)]);
    fitted = true;
    followView();
    apply(level);
    if (measured && measured === widths() && !over()) return;
    if (over()) while (level < STEPS.length && over()) apply(level + 1);
    else while (level) { apply(level - 1); if (over()) { apply(level + 1); break; } }
    measured = widths();
    // the control with the focus has gone into the gear, or come out of it
    const view = markView();
    if (wasGear && view && !inGear()) controls(view)[0]?.focus({ preventScroll: true });
    else if (!wasGear && view && gear && inGear() && view.contains(focused)) gear.button.focus({ preventScroll: true });
  }

  const inGear = () => page.matches('[' + BAR + '~="gear"]');
  // the controls GitHub shows at this width; those in the gear are unseen but still laid out
  const controls = (view: Element) => Array.from(view.querySelectorAll<HTMLElement>('summary, button, a, [role="button"]'))
    .filter((n) => !n.closest('.prr-view-gear, details > :not(summary), [popover]') && n.checkVisibility() && nameOf(n));
  const nameOf = (n: Element) => n.getAttribute('aria-label') || tips(n).map(text).join(' ') || text(n) || n.querySelector('svg[aria-label]')?.getAttribute('aria-label') || '';

  let gear: { host: HTMLElement; button: HTMLButtonElement; names: string } | null = null;
  function drawGear() {
    const view = markView(), UI = self.PRRUI;
    if (!view || !inGear()) return;
    byFor = null;
    const list = controls(view), names = list.map(nameOf).join('\n');
    if (gear && gear.host.parentNode === view && gear.names === names) return;
    const held = !!gear && document.activeElement === gear.host;
    if (gear) gear.host.remove();
    gear = null;
    if (!list.length) return;
    const menu = UI.menu.build({ icon: 'gear', name: 'View options', groups: [{ items: list.map((control) => ({ label: nameOf(control), onSelect: () => openTheirs(control) })) }] });
    menu.button.classList.add('prr-button-small', 'prr-button-quiet');
    const tip = UI.kit.el('span', { class: 'prr-tip', 'aria-hidden': 'true', style: 'left: 0; translate: none' }, 'View options');
    const anchor = UI.kit.el('span', { class: 'prr-tip-anchor prr-tip-below' }, menu.root, tip);
    // as wide as GitHub's own gear
    menu.button.style.cssText = 'gap: var(--base-size-4, 4px); padding: 0 var(--base-size-4, 4px)';
    anchor.addEventListener('toggle', (e) => anchor.toggleAttribute('data-prr-hushed', (e as ToggleEvent).newState === 'open'), true);
    UI.kit.hushTip(anchor, () => menu.button.getAttribute('aria-expanded') === 'true');
    gear = { host: UI.shadow('span', 'prr-view-gear', anchor).host, button: menu.button, names };
    // GitHub may have renamed a control since: "Show file tree" is then "Hide file tree"
    gear.host.addEventListener('pointerenter', drawGear);
    view.prepend(gear.host);
    if (held) menu.button.focus({ preventScroll: true });
  }

  // Opens GitHub's own menu, which the stylesheet puts under the gear. Its button is unseen and cannot take the focus back, so the gear does.
  function openTheirs(control: HTMLElement) {
    const details = control.matches('summary') ? control.parentElement as HTMLDetailsElement : null;
    const isOpen = () => (details ? details.open : control.getAttribute('aria-expanded') === 'true');
    const escape = (e: KeyboardEvent) => { if (e.key === 'Escape' && details!.open) details!.open = false; };
    let opened = false;
    const changed = () => {
      if (isOpen()) { opened = true; return; }
      if (!opened) return;
      stop();
      requestAnimationFrame(() => {
        const at = document.activeElement;
        drawGear();
        if (gear && inGear() && (!at || at === document.body || at === control || (details && details.contains(at)))) self.PRRUI.kit.returnFocus(gear.button);
      });
    };
    const seenOpen = new MutationObserver(changed);
    const stop = () => { seenOpen.disconnect(); if (details) details.removeEventListener('keydown', escape); };
    seenOpen.observe(details || control, { attributeFilter: ['open', 'aria-expanded'] });
    if (details) details.addEventListener('keydown', escape);
    control.click();
    changed();
    requestAnimationFrame(() => {
      // a control with no menu, such as the file tree's
      if (!opened) { stop(); drawGear(); return; }
      const box = details && details.open && details.querySelector<HTMLElement>(':scope > :not(summary)');
      if (!box || box.contains(document.activeElement)) return;
      if (!box.hasAttribute('tabindex')) box.tabIndex = -1;
      box.focus({ preventScroll: true });
    });
  }

  // GitHub's bar as GitHub has it
  function unfit() {
    release();
    fitted = false;
    level = 0;
    measured = '';
    page.removeAttribute(BAR);
    redrawn.disconnect();
    if (view) view.removeAttribute(VIEWED);
    view = null;
    bars = [];
    [PART, NAME].forEach((mark) => document.querySelectorAll('[' + mark + ']').forEach((n) => n.removeAttribute(mark)));
    if (gear) gear.host.remove();
    gear = null;
  }

  // Until the first full draw of Files changed, the bar is laid out as it was last time and GitHub's codespace button stays unseen,
  // so nothing appears and then goes. It ends with that draw, after HOLD_MS whatever happened, or at once when the extension is off.
  const FILES = /^\/[^/]+\/[^/]+\/pull\/\d+\/(files|changes)(\/|$)/;
  let bootTimer: ReturnType<typeof setTimeout> | undefined, keeping = false;

  function remembered(): string[] | null {
    try {
      const got = JSON.parse(sessionStorage.getItem(KEPT) || 'null');
      // another width of window lays the bar out another way
      return got && got.view === innerWidth && Array.isArray(got.gone) ? got.gone.filter((name: unknown) => name === 'files' || STEPS.includes(name as string)) : null;
    } catch (e) { return null; }
  }

  function release() {
    clearTimeout(bootTimer);
    page.removeAttribute(BOOT);
    keeping = false;
  }

  function hold() {
    unfit();
    if (!FILES.test(location.pathname)) return;
    const last = remembered();
    if (last) level = last.filter((name) => name !== 'files').length;
    keeping = !!last;
    page.setAttribute(BAR, (last || []).join(' '));
    followView();
    page.toggleAttribute(BOOT, inCodespaceMenu);
    bootTimer = setTimeout(() => {
      if (fitted) release(); else unfit();
      if (root.PRR && root.PRR.block) root.PRR.block.redraw();
    }, HOLD_MS);
  }

  function settle() {
    if (!fitted) { unfit(); return; }
    release();
    try { sessionStorage.setItem(KEPT, JSON.stringify({ view: innerWidth, gone: page.getAttribute(BAR)!.split(' ').filter(Boolean) })); } catch (e) { /* kept for this page only */ }
  }

  hold();
  // Turbo has the new address by the time it draws the new page
  document.addEventListener('turbo:before-render', () => { if (root.PRR_SWITCH.value !== false) hold(); });
  self.PRR_SWITCH.onGone(unfit);

  apply();
  root.PRR_TIDY = { codespace, fit, unfit, holding: () => keeping, settle, ready: read() };
  root.PRR_SWITCH.watch(() => { read(); });
  root.PRR_SETTINGS.watch(() => { read(); });
})(self);
