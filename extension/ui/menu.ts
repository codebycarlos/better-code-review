// A button with a menu, drawn like GitHub's action menu. Arrow keys, Home, End, Enter, Space and Escape work,
// and closing returns focus to the button. A pointer press lights no row; a key press starts on the first.
// build({ label, icon, name, kind, header, menuName, groups: [{ title, items: [{ label, hint, count, dot, disabled, selected, onSelect }] }] })
// kind 'bar' is a round icon button whose items pop up beside it in one row, each an icon over its `short` word.
// An item that carries `selected` is one of a set of choices: it gets a check, and the keyboard opens on the chosen one.
interface PrrMenuItem { label: string; icon?: string; short?: string; act?: string; hint?: string | null; count?: number | string | null; dot?: string | null; disabled?: boolean; selected?: boolean; onSelect?: (() => void) | null }
interface PrrMenuGroup { title?: string | null; items: PrrMenuItem[] }
interface PrrMenuData { label?: string | null; icon?: string | null; name?: string | null; kind?: string; header?: string | null; menuName?: string; dot?: string | null; groups?: PrrMenuGroup[] }
interface PrrMenuHandle {
  root: HTMLSpanElement;
  button: HTMLButtonElement;
  open(at?: number): void;
  close(returnFocus?: boolean): void;
  face(label?: string | null, lead?: string | null, dot?: string | null): void;
}
interface PrrUi { menu: { build(data: PrrMenuData): PrrMenuHandle } }

(function (root: typeof globalThis) {
  'use strict';
  const UI = (root.PRRUI = root.PRRUI || {});
  if (UI.menu) return;
  const { el, icon, id } = UI.kit;

  function build(data: PrrMenuData) {
    const groups = (data.groups || []).filter((group) => group.items.length);
    const menuId = id('prr-menu');
    const bar = data.kind === 'bar';
    const iconOnly = bar || data.kind === 'icon';
    const button = UI.kit.button(null, {
      'aria-haspopup': 'menu', 'aria-expanded': 'false',
      'aria-controls': menuId, 'aria-label': data.name
    }, ...(iconOnly ? ['icon' as const] : []));
    function face(label?: string | null, lead?: string | null, dot?: string | null) {
      button.replaceChildren(...[lead ? icon(lead) : null, dot ? el('span', { class: 'prr-dot prr-dot-' + dot }) : null,
        label && !bar ? el('span', {}, label) : null, iconOnly ? null : icon('down')].filter(Boolean) as Node[]);
    }
    face(data.label, data.icon, data.dot);

    const list = el('div', { class: 'prr-menu' + (bar ? ' prr-menu-bar' : ''), id: menuId, 'aria-orientation': bar ? 'horizontal' : null, role: 'menu', tabindex: '-1', 'aria-label': data.menuName || data.name || data.label, popover: 'auto' });
    // the browser keeps it in the top layer and closes it on an outside press
    button.popoverTargetElement = list;
    const notes: string[] = [];
    const note = (cls: string, words: string) => { const node = el('div', { class: cls, id: id('prr-menu-note'), role: 'presentation' }, words); notes.push(node.id); return node; };
    if (data.header) list.append(note('prr-menu-header', data.header));
    const items: HTMLButtonElement[] = [];
    groups.forEach((group, at) => {
      const box = el('div', { role: 'group', class: 'prr-menu-group' + (at ? ' prr-menu-divided' : '') });
      if (group.title) {
        const titleId = id('prr-group');
        box.setAttribute('aria-labelledby', titleId);
        box.append(el('div', { class: 'prr-menu-title', id: titleId, role: 'presentation' }, group.title));
      }
      group.items.forEach((item) => {
        const labelId = id('prr-label');
        const hintId = item.hint ? id('prr-hint') : null;
        const choice = item.selected !== undefined;
        const row = el('button', { type: 'button', role: choice ? 'menuitemradio' : 'menuitem', 'aria-checked': choice ? String(!!item.selected) : null, tabindex: '-1', class: 'prr-menu-item' + (choice ? ' prr-menu-choice' : ''), 'aria-labelledby': bar ? null : labelId, 'aria-label': bar ? item.label : null, title: bar ? item.hint : null, 'data-item': item.act, 'aria-describedby': hintId, 'aria-disabled': item.disabled ? 'true' : null },
          item.selected ? el('span', { class: 'prr-menu-check' }, icon('check')) : null,
          bar && item.icon ? icon(item.icon) : null,
          el('span', { class: 'prr-menu-label', id: labelId }, (bar && item.short) || item.label, item.count != null ? el('span', { class: 'prr-count' }, String(item.count)) : null),
          item.hint ? el('span', { class: 'prr-menu-hint', id: hintId }, item.hint) : null);
        // one row is lit at a time: the pointer moves the focus, so the arrow keys carry on from where it is
        row.addEventListener('pointermove', () => { const to = item.disabled ? list : row; if ((to.getRootNode() as Document).activeElement !== to) to.focus({ preventScroll: true }); });
        row.addEventListener('click', () => { if (item.disabled) return; close(true); if (item.onSelect) item.onSelect(); });
        items.push(row);
        box.append(row);
      });
      list.append(box);
    });

    if (notes.length) list.setAttribute('aria-describedby', notes.join(' '));

    // no row stays lit once the pointer is off the rows
    list.addEventListener('pointerleave', () => { if (isOpen()) list.focus({ preventScroll: true }); });
    list.addEventListener('pointermove', (event) => { if (!(event.target as Element).closest('.prr-menu-item')) list.focus({ preventScroll: true }); });
    const wrap = el('span', { class: 'prr-anchor' }, iconOnly && data.name ? UI.kit.tip(button, data.name, bar) : button, list);
    // below on Files changed, above elsewhere, as GitHub's reaction button has it
    if (bar) wrap.firstElementChild!.classList.toggle('prr-tip-above', !/\/pull\/\d+\/(files|changes)/.test(location.pathname));
    const shown = () => items.filter((row) => !row.hidden);
    const focus = (at: number) => shown()[(at + shown().length) % shown().length]!.focus();
    const isOpen = () => list.matches(':popover-open');

    // under the button, its right edges level, kept inside the window
    function place() {
      const from = button.getBoundingClientRect();
      const page = document.documentElement;
      list.style.maxHeight = '';
      const width = list.offsetWidth;
      let height = list.offsetHeight;
      if (bar) {
        const centre = from.left + from.width / 2, left = Math.max(8, Math.min(centre - width / 2, page.clientWidth - 8 - width));
        const up = from.top - 8 - height >= 8;
        Object.assign(list.style, { left: left + 'px', top: (up ? from.top - 8 - height : from.bottom + 8) + 'px', transformOrigin: (centre - left) + 'px ' + (up ? '100%' : '0') });
        return;
      }
      const under = from.bottom + 4;
      // no taller than the room on the side it opens to, so every row can be reached
      const room = { under: page.clientHeight - 8 - under, above: from.top - 12 };
      const above = height > room.under && room.above > room.under;
      const most = Math.max(96, above ? room.above : room.under);
      if (height > most) { list.style.maxHeight = most + 'px'; height = most; }
      list.style.left = Math.max(8, Math.min(from.right - width, page.clientWidth - 8 - width)) + 'px';
      list.style.top = (above ? from.top - 4 - height : under) + 'px';
    }
    const follow = (on: boolean) => ['scroll', 'resize'].forEach((type) => window[on ? 'addEventListener' : 'removeEventListener'](type, place, true));
    function open(at?: number) {
      if (!isOpen()) list.showPopover();
      button.setAttribute('aria-expanded', 'true');
      place();
      follow(true);
      if (at === -1) list.focus({ preventScroll: true });
      else focus(at === undefined ? Math.max(0, shown().findIndex((row) => row.getAttribute('aria-checked') === 'true')) : at);
    }
    function close(returnFocus?: boolean) {
      if (!isOpen()) return;
      list.hidePopover();
      if (returnFocus) button.focus();
    }
    list.addEventListener('beforetoggle', (event) => {
      if (event.newState !== 'closed') return;
      button.setAttribute('aria-expanded', 'false');
      follow(false);
    });

    button.addEventListener('click', (event) => { event.preventDefault(); if (isOpen()) close(true); else open(event.detail ? -1 : undefined); });
    button.addEventListener('keydown', (event) => {
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
      event.preventDefault();
      if (button.getAttribute('aria-disabled') === 'true') return;
      open(event.key === 'ArrowUp' ? shown().length - 1 : undefined);
    });
    list.addEventListener('keydown', (event) => {
      const at = shown().indexOf(event.target as HTMLButtonElement);
      const back = at < 0 ? shown().length - 1 : at - 1;
      const moves = { ArrowDown: at + 1, ArrowUp: back, Home: 0, End: shown().length - 1, ...(bar ? { ArrowRight: at + 1, ArrowLeft: back } : {}) };
      if (event.key in moves) { event.preventDefault(); focus((moves as Record<string, number>)[event.key]!); return; }
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(true); return; }
      if (event.key === 'Tab') { close(false); return; }
      // a letter goes to the next item that starts with it
      if (event.key.length !== 1 || event.key === ' ' || event.ctrlKey || event.metaKey || event.altKey) return;
      const letter = event.key.toLowerCase();
      for (let step = 1; step <= shown().length; step++) {
        const next = (Math.max(at, -1) + step) % shown().length;
        const label = shown()[next]!.querySelector('.prr-menu-label')!.textContent!.trim().toLowerCase();
        if (label.startsWith(letter)) { event.preventDefault(); focus(next); return; }
      }
    });

    return { root: wrap, button, open, close, face };
  }

  UI.menu = { build };
})(self);
