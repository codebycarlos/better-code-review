// A button with a menu, drawn like GitHub's action menu. Arrow keys, Home, End, Enter, Space and Escape work,
// and closing returns focus to the button.
// build({ label, icon, name, kind, header, footer, groups: [{ title, items: [{ label, hint, count, dot, onSelect }] }] })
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

    const list = el('div', { class: 'prr-menu', id: menuId, role: 'menu', 'aria-label': data.name || data.label, hidden: true });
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
        const hintId = item.hint ? id('prr-hint') : null;
        const row = el('button', { type: 'button', role: 'menuitem', tabindex: '-1', class: 'prr-menu-item', 'aria-describedby': hintId },
          el('span', { class: 'prr-menu-label' }, item.label, item.count != null ? el('span', { class: 'prr-count' }, String(item.count)) : null),
          item.hint ? el('span', { class: 'prr-menu-hint', id: hintId }, item.hint) : null);
        row.addEventListener('click', () => { close(true); if (item.onSelect) item.onSelect(); });
        items.push(row);
        box.append(row);
      });
      list.append(box);
    });

    if (data.footer) list.append(el('div', { class: 'prr-menu-footer prr-menu-divided', role: 'presentation' }, data.footer));

    const wrap = el('span', { class: 'prr-anchor' }, button, list);
    const focus = (at) => items[(at + items.length) % items.length].focus();
    const outside = (event) => { if (!event.composedPath().includes(wrap)) close(false); };

    function place() {
      list.style.transform = '';
      const box = list.getBoundingClientRect();
      const width = document.documentElement.clientWidth;
      const shift = box.left < 8 ? 8 - box.left : Math.min(0, width - 8 - box.right);
      if (shift) list.style.transform = 'translateX(' + shift + 'px)';
    }
    function open(at) {
      list.hidden = false;
      button.setAttribute('aria-expanded', 'true');
      place();
      focus(at || 0);
      document.addEventListener('pointerdown', outside, true);
    }
    function close(returnFocus) {
      if (list.hidden) return;
      list.hidden = true;
      button.setAttribute('aria-expanded', 'false');
      document.removeEventListener('pointerdown', outside, true);
      if (returnFocus) button.focus();
    }

    button.addEventListener('click', () => (list.hidden ? open(0) : close(true)));
    button.addEventListener('keydown', (event) => {
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
      event.preventDefault();
      open(event.key === 'ArrowUp' ? items.length - 1 : 0);
    });
    list.addEventListener('keydown', (event) => {
      const at = items.indexOf(event.target);
      const moves = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: items.length - 1 };
      if (event.key in moves) { event.preventDefault(); focus(moves[event.key]); return; }
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(true); return; }
      if (event.key === 'Tab') close(false);
    });

    return { root: wrap, button, open, close, face };
  }

  UI.menu = { build };
})(self);
