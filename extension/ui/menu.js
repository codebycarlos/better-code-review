// A button with a menu, drawn like GitHub's action menu. Arrow keys, Home, End, Enter, Space and Escape work,
// and closing returns focus to the button. A pointer press lights no row; a key press starts on the first.
// build({ label, icon, name, kind, header, footer, menuName, groups: [{ title, items: [{ label, hint, count, dot, disabled, onSelect }] }] })
(function (root) {
  'use strict';
  const UI = (root.PRRUI = root.PRRUI || {});
  if (UI.menu) return;
  const { el, icon, id } = UI.kit;

  function build(data) {
    const groups = (data.groups || []).filter((group) => group.items.length);
    const menuId = id('prr-menu');
    const iconOnly = data.kind === 'icon';
    const button = el('button', {
      type: 'button', class: 'prr-button' + (iconOnly ? ' prr-button-icon' : ''), 'aria-haspopup': 'menu', 'aria-expanded': 'false',
      'aria-controls': menuId, 'aria-label': data.name
    });
    function face(label, lead, dot) {
      button.replaceChildren(...[lead ? icon(lead) : null, dot ? el('span', { class: 'prr-dot prr-dot-' + dot }) : null,
        label ? el('span', {}, label) : null, iconOnly ? null : icon('down')].filter(Boolean));
    }
    face(data.label, data.icon, data.dot);

    const list = el('div', { class: 'prr-menu', id: menuId, role: 'menu', tabindex: '-1', 'aria-label': data.menuName || data.name || data.label, popover: 'auto' });
    // the browser keeps it in the top layer and closes it on an outside press
    button.popoverTargetElement = list;
    if (data.header) list.append(el('div', { class: 'prr-menu-header', role: 'presentation' }, data.header));
    const items = [];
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
        const row = el('button', { type: 'button', role: 'menuitem', tabindex: '-1', class: 'prr-menu-item' + (item.danger ? ' prr-menu-danger' : ''), 'aria-labelledby': labelId, 'aria-describedby': hintId, 'aria-disabled': item.disabled ? 'true' : null },
          el('span', { class: 'prr-menu-label', id: labelId }, item.label, item.count != null ? el('span', { class: 'prr-count' }, String(item.count)) : null),
          item.hint ? el('span', { class: 'prr-menu-hint', id: hintId }, item.hint) : null);
        // one row is lit at a time: the pointer moves the focus, so the arrow keys carry on from where it is
        row.addEventListener('pointermove', () => { if (row.getRootNode().activeElement !== row) row.focus({ preventScroll: true }); });
        row.addEventListener('click', () => { if (item.disabled) return; close(true); if (item.onSelect) item.onSelect(); });
        items.push(row);
        box.append(row);
      });
      list.append(box);
    });

    if (data.footer) list.append(el('div', { class: 'prr-menu-footer prr-menu-divided', role: 'presentation' }, data.footer));

    const wrap = el('span', { class: 'prr-anchor' }, button, list);
    const focus = (at) => items[(at + items.length) % items.length].focus();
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
    const follow = (on) => ['scroll', 'resize'].forEach((type) => window[on ? 'addEventListener' : 'removeEventListener'](type, place, true));
    function open(at) {
      if (!isOpen()) list.showPopover();
      button.setAttribute('aria-expanded', 'true');
      place();
      follow(true);
      if (at === -1) list.focus({ preventScroll: true });
      else focus(at || 0);
    }
    function close(returnFocus) {
      if (!isOpen()) return;
      list.hidePopover();
      if (returnFocus) button.focus();
    }
    list.addEventListener('beforetoggle', (event) => {
      if (event.newState !== 'closed') return;
      button.setAttribute('aria-expanded', 'false');
      follow(false);
    });

    button.addEventListener('click', (event) => { event.preventDefault(); if (isOpen()) close(true); else open(event.detail ? -1 : 0); });
    button.addEventListener('keydown', (event) => {
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
      event.preventDefault();
      open(event.key === 'ArrowUp' ? items.length - 1 : 0);
    });
    list.addEventListener('keydown', (event) => {
      const at = items.indexOf(event.target);
      const moves = { ArrowDown: at + 1, ArrowUp: at < 0 ? items.length - 1 : at - 1, Home: 0, End: items.length - 1 };
      if (event.key in moves) { event.preventDefault(); focus(moves[event.key]); return; }
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(true); return; }
      if (event.key === 'Tab') close(false);
    });

    return { root: wrap, button, open, close, face };
  }

  UI.menu = { build };
})(self);
