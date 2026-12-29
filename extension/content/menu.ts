// Puts the actions of a finding in GitHub's own three-dot menu of its pending comment, so the comment gets no buttons of its own.
// React page: the menu is a Primer ActionMenu, drawn in #__primerPortalRoot__ only while it is open,
//   ul[role=menu][aria-labelledby=<the three-dot button's id>] > li[role=menuitem]. Each item here is a copy of one of GitHub's
//   own items, made again every time the menu opens, so it takes GitHub's look whatever its class names are that day.
// Classic markup (the Conversation tab, the old Files page): details > summary + details-menu[role=menu]. The menu holds an
//   include-fragment until it is first opened, so the items go in when it opens and again when GitHub's own items arrive.
// A copy has none of React's handlers, so each item listens for itself: a real click, and Enter or Space. Arrow keys are left
// to GitHub. When the menu cannot take the items, the page says so (data-prr-state "menu-miss") and the menu gets one disabled line.
// The Comments side panel gets no items: its comments carry no id to match a finding by.
interface PrrPageMenu { problem: string; refresh(): void; remove(): void }
interface PrrMenuEntry { key: string; label: string; disabled?: boolean; run?(ctx: { afterClose(fn: () => unknown): void }): unknown }
interface Prr { menu: PrrPageMenu }
(function (PRR: Prr) {
  'use strict';
  if (PRR.menu) return;
  const C = PRR.anchors.comments;
  const D = PRR.block;
  const ITEM = 'prr-menu-item', DIVIDER = 'prr-menu-divider';
  const OURS = '.' + ITEM + ', .' + DIVIDER;
  const MISS = 'Better Code Review could not add its items here';
  const REACT_MENU = 'ul[role="menu"][aria-labelledby]';
  const DOUBLE_MS = 400;
  const SVG = 'http://www.w3.org/2000/svg';
  // GitHub's own Octicons (16px), so an item's icon matches its neighbours.
  const ICONS = {
    copy: ['M0 6.75C0 5.784.784 5 1.75 5h1.5a.75.75 0 0 1 0 1.5h-1.5a.25.25 0 0 0-.25.25v7.5c0 .138.112.25.25.25h7.5a.25.25 0 0 0 .25-.25v-1.5a.75.75 0 0 1 1.5 0v1.5A1.75 1.75 0 0 1 9.25 16h-7.5A1.75 1.75 0 0 1 0 14.25Z',
      'M5 1.75C5 .784 5.784 0 6.75 0h7.5C15.216 0 16 .784 16 1.75v7.5A1.75 1.75 0 0 1 14.25 11h-7.5A1.75 1.75 0 0 1 5 9.25Zm1.75-.25a.25.25 0 0 0-.25.25v7.5c0 .138.112.25.25.25h7.5a.25.25 0 0 0 .25-.25v-7.5a.25.25 0 0 0-.25-.25Z'],
    comment: ['M1 2.75C1 1.784 1.784 1 2.75 1h10.5c.966 0 1.75.784 1.75 1.75v7.5A1.75 1.75 0 0 1 13.25 12H9.06l-2.573 2.573A1.458 1.458 0 0 1 4 13.543V12H2.75A1.75 1.75 0 0 1 1 10.25Zm1.75-.25a.25.25 0 0 0-.25.25v7.5c0 .138.112.25.25.25h2a.75.75 0 0 1 .75.75v2.19l2.72-2.72a.749.749 0 0 1 .53-.22h4.5a.25.25 0 0 0 .25-.25v-7.5a.25.25 0 0 0-.25-.25Z'],
    code: ['m11.28 3.22 4.25 4.25a.75.75 0 0 1 0 1.06l-4.25 4.25a.749.749 0 0 1-1.275-.326.749.749 0 0 1 .215-.734L13.94 8l-3.72-3.72a.749.749 0 0 1 .326-1.275.749.749 0 0 1 .734.215Zm-6.56 0a.751.751 0 0 1 1.042.018.751.751 0 0 1 .018 1.042L2.06 8l3.72 3.72a.749.749 0 0 1-.326 1.275.749.749 0 0 1-.734-.215L.47 8.53a.75.75 0 0 1 0-1.06Z'],
    pencil: ['M11.013 1.427a1.75 1.75 0 0 1 2.474 0l1.086 1.086a1.75 1.75 0 0 1 0 2.474l-8.61 8.61c-.21.21-.47.364-.756.445l-3.251.93a.75.75 0 0 1-.927-.928l.929-3.25c.081-.286.235-.547.445-.758l8.61-8.61Zm.176 4.823L9.75 4.81l-6.286 6.287a.253.253 0 0 0-.064.108l-.558 1.953 1.953-.558a.253.253 0 0 0 .108-.064Zm1.238-3.763a.25.25 0 0 0-.354 0L10.811 3.75l1.439 1.44 1.263-1.263a.25.25 0 0 0 0-.354Z'],
    question: ['M0 8a8 8 0 1 1 16 0A8 8 0 0 1 0 8Zm8-6.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13ZM6.92 6.085h.001a.749.749 0 1 1-1.342-.67c.169-.339.436-.701.849-.977C6.845 4.16 7.369 4 8 4a2.756 2.756 0 0 1 1.637.525c.503.377.863.965.863 1.725 0 .448-.115.83-.329 1.15-.205.307-.47.513-.692.662-.109.072-.22.138-.313.195l-.006.004a6.24 6.24 0 0 0-.26.16.952.952 0 0 0-.276.245.75.75 0 0 1-1.248-.832c.184-.264.42-.489.692-.661.103-.067.207-.132.313-.195l.007-.004c.1-.061.182-.11.258-.161a.969.969 0 0 0 .277-.245C8.96 6.514 9 6.427 9 6.25a.612.612 0 0 0-.262-.525A1.27 1.27 0 0 0 8 5.5c-.369 0-.595.09-.74.187a1.01 1.01 0 0 0-.34.398ZM9 11a1 1 0 1 1-2 0 1 1 0 0 1 2 0Z']
  };
  const KEY_ICONS = { improve: 'pencil', ask: 'question', note: 'comment', editor: 'code', link: 'copy' };
  const M = (PRR.menu = { problem: '' } as PrrPageMenu);

  function report(detail: string) {
    M.problem = detail;
    PRR.setState('menu-miss', detail);
  }
  // The state goes back to what the loop last said once a menu takes its items again.
  function mended() { M.problem = ''; }

  function icon(name: string | undefined) {
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    svg.setAttribute('class', 'octicon');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('width', '16');
    svg.setAttribute('height', '16');
    svg.setAttribute('fill', 'currentColor');
    svg.style.verticalAlign = 'text-bottom';
    (ICONS[name as keyof typeof ICONS] || []).forEach((d) => { const path = document.createElementNS(SVG, 'path'); path.setAttribute('d', d); svg.appendChild(path); });
    return svg;
  }

  // Runs the item and closes the menu. The action starts inside the click or key press itself, because the clipboard asks for that.
  function activate(e: Event, item: PrrMenuEntry, close: () => void, button: HTMLElement | null) {
    if (!e.isTrusted || item.disabled || !item.run) return;
    const after: (() => unknown)[] = [];
    try { Promise.resolve(item.run({ afterClose: (fn: () => unknown) => after.push(fn) })).catch(() => {}); } catch (err) { /* the item reports its own failures */ }
    // a box the item put the cursor in keeps it: closing the menu would hand focus to the three dots
    let box = document.activeElement;
    while (box && box.shadowRoot && box.shadowRoot.activeElement) box = box.shadowRoot.activeElement;
    if (box && (box.tagName === 'TEXTAREA' || box.tagName === 'INPUT')) after.push(() => (box as HTMLElement).focus());
    close();
    // GitHub gives focus back to the three-dot button when its menu closes, so what an item wants focused comes after that.
    const settle = () => after.forEach((fn) => { try { fn(); } catch (err) { /* the panel is gone */ } });
    if (after.length) {
      setTimeout(settle, 60);
      setTimeout(() => { if (document.activeElement === button || document.activeElement === document.body) settle(); }, 320);
    }
  }
  // What each of our nodes runs now. A label that changes while the menu is open ("Open in editor" to "Open in Zed", "Note for
  // Claude" to "Edit note") is written into the node that is there, so a press that has already started still lands on it.
  const live = new WeakMap<Element, PrrMenuEntry>();
  function listen(node: HTMLElement, close: () => void, button: HTMLElement | null) {
    const run = (e: Event) => { const item = live.get(node); if (item) activate(e, item, close, button); };
    let pressedAt = 0;
    node.addEventListener('click', (e) => {
      if (!e.isTrusted) return;
      e.preventDefault();
      if (Date.now() - pressedAt < DOUBLE_MS) return;       // the click a browser adds to Enter or Space on a button: the key press chose it already
      run(e);
    });
    node.addEventListener('keydown', (e) => {
      const press = e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar';
      if (!press || !e.isTrusted) return;
      e.preventDefault();
      pressedAt = Date.now();
      run(e);
    });
  }
  // Which items, in which order: the part that decides whether the nodes are made again. The words are not part of it.
  const shape = (items: PrrMenuEntry[]) => items.map((i) => i.key + (i.disabled ? '!' : '')).join('\u0002');
  const inARow = (nodes: Element[]) => nodes.every((n, i) => (i ? nodes[i - 1].nextElementSibling === n : true));

  // ---- the React menu -------------------------------------------------------------------------------------------------------------

  const usable = (li: Element) => !li.matches(OURS) && li.getAttribute('aria-disabled') !== 'true' && li.getAttribute('data-variant') !== 'danger';
  const labelOf = (li: Element) => li.querySelector('[data-component="ActionList.Item.Label"]') || li.querySelector('[id$="--label"]');
  const STRIP = ['id', 'aria-labelledby', 'aria-describedby', 'aria-keyshortcuts', 'data-telemetry-action', 'data-testid', 'data-variant', 'aria-checked', 'aria-selected'];
  const EXTRAS = '[data-component="ActionList.TrailingVisual"], [data-component="ActionList.TrailingAction"], [data-component="ActionList.Description"], [data-component="ActionList.Selection"], kbd';

  function closeReact(menu: Element, button: HTMLElement | null) {
    const from = menu.querySelector('.' + ITEM) || menu;
    from.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, which: 27, bubbles: true, cancelable: true }));
    setTimeout(() => {
      if (!menu.isConnected) return;
      if (button && button.isConnected && button.getAttribute('aria-expanded') === 'true') button.click();
    }, 200);
  }

  const words = new WeakMap<Element, Element>();     // our li -> the element that holds its words
  function relabelReact(li: Element, item: PrrMenuEntry) {
    live.set(li, item);
    const label = words.get(li);
    if (!label || label.textContent === item.label) return;
    label.textContent = item.label;
    li.setAttribute('aria-label', item.label);
  }
  function reactItem(template: HTMLElement, item: PrrMenuEntry, menu: Element, button: HTMLElement | null) {
    const li = template.cloneNode(true) as HTMLElement;
    STRIP.forEach((name) => li.removeAttribute(name));
    li.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'));
    li.querySelectorAll(EXTRAS).forEach((n) => n.remove());
    li.classList.add(ITEM);
    li.dataset.prrItem = item.key;
    li.setAttribute('role', 'menuitem');
    li.setAttribute('tabindex', '-1');
    li.setAttribute('aria-label', item.label);
    const label = labelOf(li) as HTMLElement;
    label.textContent = item.label;
    words.set(li, label);
    live.set(li, item);
    const visual = li.querySelector('[data-component="ActionList.LeadingVisual"]');
    if (visual) visual.replaceChildren(icon(KEY_ICONS[item.key as keyof typeof KEY_ICONS]));
    if (item.disabled) {
      li.setAttribute('aria-disabled', 'true');
      li.style.cursor = 'default';
      li.style.color = 'var(--control-fgColor-disabled, var(--fgColor-disabled, #818b98))';
      label.style.color = 'inherit';
    }
    listen(li, () => closeReact(menu, button), button);
    return li;
  }
  // The last of GitHub's own dividers: Edit and Delete follow it, and the items go before it, in a group of their own.
  function lastDivider(menu: Element) {
    const all = Array.from(menu.children).filter((n) => !n.matches(OURS) && (n.getAttribute('data-component') === 'ActionList.Divider' || n.getAttribute('role') === 'separator'));
    return all[all.length - 1] || null;
  }
  function plainMiss(tag: 'li') {
    const node = PRR.el(tag, ITEM, MISS);
    node.dataset.prrItem = 'miss';
    node.setAttribute('role', 'menuitem');
    node.setAttribute('aria-disabled', 'true');
    node.setAttribute('tabindex', '-1');
    node.style.cssText = 'display:block;padding:var(--base-size-6, 6px) var(--base-size-16, 16px);font-size:14px;line-height:20px;color:var(--fgColor-muted,#59636e);cursor:default;list-style:none';
    return node;
  }

  // GitHub offers "Copy link" itself on a submitted comment, so ours would be a second one
  function itemsFor(hit: Parameters<typeof PRR.actions.items>[0], menu: Element): PrrMenuEntry[] {
    const theirs = Array.from(menu.querySelectorAll('[role="menuitem"], .dropdown-item, clipboard-copy'))
      .some((n) => !n.closest(OURS) && /^copy link$/i.test((n.textContent || '').trim()));
    return PRR.actions.items(hit).filter((item: PrrMenuEntry) => !(theirs && item.key === 'link'));
  }

  function syncReact(menu: Element) {
    const button = C.menuButton(menu);
    const mine = Array.from(menu.querySelectorAll<HTMLElement>(OURS));
    const hit = button ? D.hit(button) : null;
    if (!hit) { mine.forEach((n) => n.remove()); return; }
    const kebab = C.kebab(hit.comment);
    if (!kebab || kebab.button !== button) { mine.forEach((n) => n.remove()); return; }     // another menu of the comment, such as its reactions
    const template = Array.from(menu.querySelectorAll<HTMLElement>('li[role="menuitem"]')).find((li: HTMLElement) => usable(li) && labelOf(li));
    if (!template) {
      const said = mine.length === 1 && mine[0]!.dataset.prrItem === 'miss' && mine[0] === menu.lastElementChild;
      if (!said) { mine.forEach((n) => n.remove()); menu.appendChild(plainMiss('li')); }
      report('the three-dot menu of comment ' + (hit.comment.id || hit.comment.nodeId) + ' has no item to copy');
      return;
    }
    const items = itemsFor(hit, menu);
    if (!items.length) { mine.forEach((n) => n.remove()); return; }
    const want = hit.finding.id + '\u0003' + shape(items);
    const intact = mine.length === items.length + 1 && mine[0]!.dataset.prrSignature === want && inARow(mine);
    if (intact) { mine.filter((n) => n.classList.contains(ITEM)).forEach((n, i) => relabelReact(n, items[i]!)); mended(); return; }
    const focused = mine.find((n) => n === document.activeElement);
    mine.forEach((n) => n.remove());
    const before = lastDivider(menu);
    const dividerFrom = before || null;
    let divider: HTMLElement;
    if (dividerFrom) {
      divider = dividerFrom.cloneNode(true) as HTMLElement;
      divider.removeAttribute('id');
    } else {
      divider = PRR.el('li');
      divider.setAttribute('role', 'separator');
      divider.setAttribute('aria-hidden', 'true');
      divider.style.cssText = 'display:block;height:1px;margin:var(--base-size-8, 8px) 0;padding:0;list-style:none;background:var(--borderColor-muted,#d1d9e0b3)';
    }
    divider.classList.add(DIVIDER);
    const made = items.map((item) => reactItem(template, item, menu, button));
    // with a divider of GitHub's to stand before: [ours divider, items] go before it; without one the items lead the menu and the divider follows them
    if (before) before.before(divider, ...made); else menu.prepend(...made, divider);
    (before ? divider : made[0]!).dataset.prrSignature = want;
    if (focused) { const again = made.find((n) => n.dataset.prrItem === focused.dataset.prrItem); if (again) again.focus(); }
    mended();
  }

  // ---- the classic menu -----------------------------------------------------------------------------------------------------------

  const open = new Map<HTMLDetailsElement, MutationObserver>();          // details -> the observer of its menu, while it is open
  function closeClassic(details: HTMLDetailsElement) {
    setTimeout(() => {
      if (details.open) details.open = false;
      const summary = details.querySelector<HTMLElement>(':scope > summary');
      // the item that was pressed is hidden now: focus goes where GitHub puts it when one of its own items is chosen
      const lost = details.contains(document.activeElement) || document.activeElement === document.body;
      if (summary && lost) summary.focus();
    }, 0);
  }
  function classicItem(template: Element | null, item: PrrMenuEntry, details: HTMLDetailsElement) {
    const node = document.createElement('button');
    node.type = 'button';
    const copied = template ? Array.from(template.classList).filter((c) => !/^js-/.test(c) && c !== 'menu-item-danger') : ['dropdown-item', 'btn-link'];
    node.className = copied.join(' ');
    node.classList.add(ITEM);
    node.dataset.prrItem = item.key;
    node.setAttribute('role', 'menuitem');
    node.textContent = item.label;
    live.set(node, item);
    if (item.disabled) { node.setAttribute('aria-disabled', 'true'); node.style.cursor = 'default'; node.style.color = 'var(--fgColor-muted, #59636e)'; }
    listen(node, () => closeClassic(details), details.querySelector<HTMLElement>(':scope > summary'));
    return node;
  }
  function syncClassic(details: HTMLDetailsElement) {
    const menu: Element | null = C.classicMenu(details);
    if (!menu) return;
    const mine = Array.from(menu.querySelectorAll<HTMLElement>(OURS));
    const hit = D.hit(details);
    const kebab = hit ? C.kebab(hit.comment) : null;
    if (!hit || !kebab || kebab.details !== details) { mine.forEach((n) => n.remove()); return; }
    const theirs = Array.from(menu.querySelectorAll('[role="menuitem"], .dropdown-item') as NodeListOf<Element>).filter((n) => !n.matches(OURS));
    const template = theirs.find((n) => !n.classList.contains('menu-item-danger')) || theirs[0] || null;
    // GitHub fetches its own items on the first open. Ours do not wait for them: they go in at once, in GitHub's default classes, and
    // are drawn again from a real sibling when the fetch lands (the observer calls this again, and the signature differs).
    const items = itemsFor(hit, menu);
    if (!items.length) { mine.forEach((n) => n.remove()); return; }
    const want = hit.finding.id + '\u0003' + shape(items) + '\u0003' + (template ? template.className : '');
    const intact = mine.length === items.length + 1 && mine[0]!.dataset.prrSignature === want && mine[0] === menu.firstElementChild && inARow(mine);
    if (intact) {
      mine.slice(0, items.length).forEach((n, i) => { live.set(n, items[i]!); if (n.textContent !== items[i]!.label) n.textContent = items[i]!.label; });
      mended();
      return;
    }
    const focused = mine.find((n) => n === document.activeElement);
    mine.forEach((n) => n.remove());
    const made = items.map((item) => classicItem(template, item, details));
    made[0]!.dataset.prrSignature = want;
    const divider = PRR.el('div', 'dropdown-divider ' + DIVIDER);
    divider.setAttribute('role', 'none');
    menu.prepend(...made, divider);
    if (focused) { const again = made.find((n) => n.dataset.prrItem === focused.dataset.prrItem); if (again) again.focus(); }
    mended();
  }
  function watchClassic(details: HTMLDetailsElement) {
    const menu = C.classicMenu(details);
    if (!menu || open.has(details)) return;
    const observer = new MutationObserver(() => { if (!PRR.isOff()) syncClassic(details); });
    observer.observe(menu, { childList: true, subtree: true });
    open.set(details, observer);
  }
  // A closed menu holds nothing of ours: the items are made when it opens, so they never show words from the last time.
  function unwatch(details: HTMLDetailsElement) {
    const observer = open.get(details);
    if (observer) observer.disconnect();
    open.delete(details);
    const menu = C.classicMenu(details);
    if (menu) menu.querySelectorAll(OURS).forEach((n: Element) => n.remove());
  }
  // toggle does not bubble, so it is caught on its way down.
  document.addEventListener('toggle', (e) => {
    const details = e.target;
    if (!(details instanceof HTMLDetailsElement) || !C.classicMenu(details) || !C.boxOf(details)) return;
    if (!details.open) { unwatch(details); return; }
    if (PRR.isOff()) return;
    watchClassic(details);
    syncClassic(details);
  }, true);

  // ---- every open menu ------------------------------------------------------------------------------------------------------------

  // Draws the items of every open menu again: a label changed (Edit note, Hide reason, the editor's name), or React redrew the menu.
  M.refresh = function () {
    if (PRR.isOff()) { M.remove(); return; }
    document.querySelectorAll(REACT_MENU).forEach((menu) => { try { syncReact(menu); } catch (e) { report('the three-dot menu could not be read: ' + String(e).slice(0, 80)); } });
    open.forEach((observer, details) => { if (!details.isConnected || !details.open) unwatch(details); else syncClassic(details); });
    document.querySelectorAll('details[open] > details-menu').forEach((menu) => {
      const details = menu.parentElement as HTMLDetailsElement;
      if (!open.has(details) && C.boxOf(details)) { watchClassic(details); syncClassic(details); }
    });
  };
  M.remove = function () {
    document.querySelectorAll(OURS).forEach((n) => n.remove());
    open.forEach((observer) => observer.disconnect());
    open.clear();
    M.problem = '';
  };

  // React draws the menu when it opens and may draw it again while it is open, so every change to the page is a reason to look.
  // A change that only adds or removes this extension's own nodes is not: that would answer itself for ever.
  const own = (n: Node) => n.nodeType !== 1 || ((n as Element).classList && ((n as Element).classList.contains(ITEM) || (n as Element).classList.contains(DIVIDER)));
  const concerns = (m: MutationRecord) => {
    if (Array.from(m.addedNodes).every(own) && Array.from(m.removedNodes).every((n) => n.nodeType !== 1)) return false;
    const target = m.target.nodeType === 1 ? m.target as Element : m.target.parentElement;
    if (target && target.closest && target.closest(REACT_MENU)) return true;
    return Array.from(m.addedNodes).some((n) => n.nodeType === 1 && ((n as Element).matches(REACT_MENU) || (n as Element).querySelector(REACT_MENU)));
  };
  PRR.loop.watch((muts: MutationRecord[]) => { if (muts.some(concerns)) M.refresh(); });
})(self.PRR);
