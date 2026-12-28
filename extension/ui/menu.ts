// A button with a menu, drawn like GitHub's action menu. Arrow keys, Home, End, Enter, Space and Escape work,
// and closing returns focus to the button. A pointer press lights no row; a key press starts on the first.
// build({ label, icon, name, kind, header, footer, menuName, groups: [{ title, items: [{ label, hint, count, dot, disabled, selected, onSelect }] }] })
// An item that carries `selected` is one of a set of choices: it gets a check, and the keyboard opens on the chosen one.
interface PrrMenuItem { label: string; hint?: string | null; count?: number | string | null; dot?: string | null; disabled?: boolean; danger?: boolean; selected?: boolean; onSelect?: (() => void) | null }
interface PrrMenuGroup { title?: string | null; items: PrrMenuItem[] }
interface PrrMenuData { label?: string | null; icon?: string | null; name?: string | null; kind?: string; header?: string | null; footer?: string | null; menuName?: string; dot?: string | null; groups?: PrrMenuGroup[] }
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
    const iconOnly = data.kind === 'icon';
    const button = UI.kit.button(null, {
      'aria-haspopup': 'menu', 'aria-expanded': 'false',
      'aria-controls': menuId, 'aria-label': data.name
    }, ...(iconOnly ? ['icon' as const] : []));
    function face(label?: string | null, lead?: string | null, dot?: string | null) {
      button.replaceChildren(...[lead ? icon(lead) : null, dot ? el('span', { class: 'prr-dot prr-dot-' + dot }) : null,
        label ? el('span', {}, label) : null, iconOnly ? null : icon('down')].filter(Boolean) as Node[]);
    }
    face(data.label, data.icon, data.dot);

    const list = el('div', { class: 'prr-menu', id: menuId, role: 'menu', tabindex: '-1', 'aria-label': data.menuName || data.name || data.label, popover: 'auto' });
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
        const row = el('button', { type: 'button', role: choice ? 'menuitemradio' : 'menuitem', 'aria-checked': choice ? String(!!item.selected) : null, tabindex: '-1', class: 'prr-menu-item' + (choice ? ' prr-menu-choice' : '') + (item.danger ? ' prr-menu-danger' : ''), 'aria-labelledby': labelId, 'aria-describedby': hintId, 'aria-disabled': item.disabled ? 'true' : null },
          item.selected ? el('span', { class: 'prr-menu-check' }, icon('check')) : null,
          el('span', { class: 'prr-menu-label', id: labelId }, item.label, item.count != null ? el('span', { class: 'prr-count' }, String(item.count)) : null),
          item.hint ? el('span', { class: 'prr-menu-hint', id: hintId }, item.hint) : null);
        // one row is lit at a time: the pointer moves the focus, so the arrow keys carry on from where it is
        row.addEventListener('pointermove', () => { const to = item.disabled ? list : row; if ((to.getRootNode() as Document).activeElement !== to) to.focus({ preventScroll: true }); });
        row.addEventListener('click', () => { if (item.disabled) return; close(true); if (item.onSelect) item.onSelect(); });
        items.push(row);
        box.append(row);
      });
      list.append(box);
    });

    if (data.footer) list.append(note('prr-menu-footer prr-menu-divided', data.footer));
    if (notes.length) list.setAttribute('aria-describedby', notes.join(' '));

    // no row stays lit once the pointer is off the rows
    list.addEventListener('pointerleave', () => { if (isOpen()) list.focus({ preventScroll: true }); });
    list.addEventListener('pointermove', (event) => { if (!(event.target as Element).closest('.prr-menu-item')) list.focus({ preventScroll: true }); });
    const wrap = el('span', { class: 'prr-anchor' }, button, list);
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
      const moves = { ArrowDown: at + 1, ArrowUp: at < 0 ? shown().length - 1 : at - 1, Home: 0, End: shown().length - 1 };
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
