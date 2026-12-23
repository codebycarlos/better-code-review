// The Checks tab's list: what was checked, what was not, and why, from the review file's checks, conventions and files.
// The pane it goes in is a shadow root, so the styles come with it. The colour names are the pane's.
(function (root) {
  'use strict';
  const UI = (root.PRRUI = root.PRRUI || {});
  if (UI.checksList) return;
  const SHOWN = 2;
  const NONE = 'No conventions are set up, so none were checked.';
  const CSS = '.prr-checked{margin:16px 0 0;padding:0;list-style:none;border:1px solid var(--c-line);border-radius:6px}'
    + '.prr-checked>li{padding:8px 16px;border-top:1px solid var(--c-line)}.prr-checked>li:first-child{border-top:0}'
    + '.prr-checked .top{display:flex;justify-content:space-between;gap:16px}.prr-checked .name{font-weight:600}'
    + '.prr-checked .side,.prr-checked .note,.prr-checked ul,.prr-none{color:var(--c-muted)}.prr-checked .note,.prr-checked ul{margin:2px 0 0;padding:0;font-size:12px;list-style:none}.prr-none{margin:16px 0 0}.prr-again{font:inherit;font-weight:500;height:32px;padding:0 12px;margin-top:8px;box-sizing:border-box;border:1px solid var(--c-line);border-radius:6px;background:var(--bgColor-muted,#f6f8fa);color:var(--c-fg);cursor:pointer}.prr-again:hover{background:var(--button-default-bgColor-hover,#eff2f5)}.prr-again:active{background:var(--button-default-bgColor-active,#e6eaef)}.prr-again:focus-visible{outline:2px solid var(--focus-outlineColor,#0969da);outline-offset:2px}[data-color-mode=dark] .prr-again{background:var(--bgColor-muted,#212830)}[data-color-mode=dark] .prr-again:hover{background:var(--button-default-bgColor-hover,#262c36)}[data-color-mode=dark] .prr-again:active{background:var(--button-default-bgColor-active,#2a313c)}';

  const el = (...args) => UI.kit.el(...args);
  const count = (n) => (n ? UI.kit.plural(n, 'comment', 'comments') : 'No comments');

  function row(name, side, notes, titles) {
    const item = el('li', {}, el('div', { class: 'top' }, el('span', { class: 'name' }, name), el('span', { class: 'side' }, side)));
    notes.filter(Boolean).forEach((note) => item.append(el('p', { class: 'note' }, note)));
    if (titles && titles.length) {
      const list = el('ul', {}, ...titles.slice(0, SHOWN).map((title) => el('li', {}, title)));
      if (titles.length > SHOWN) list.append(el('li', {}, 'and ' + (titles.length - SHOWN) + ' more'));
      item.append(list);
    }
    return item;
  }

  function filesRow(files) {
    const unread = files.not_read || [];
    const total = files.total || unread.length;
    if (!total) return null;
    return row('Files', (total - unread.length) + ' of ' + total + ' read', unread.length ? ['Not read: ' + unread.map((f) => f.path).join(', ')] : []);
  }

  // data: {checks: [{name, state, note, titles}], conventions: {state, note} | null, files: {total, not_read}}.
  function build(data, handlers) {
    const conventions = data.conventions || {};
    const wrap = el('div', { class: 'prr-checks-list' });
    if (conventions.state === 'not_loaded') {
      const again = el('button', { type: 'button', class: 'prr-again' }, 'Try again');
      again.addEventListener('click', () => handlers.tryAgain());
      wrap.append(el('p', { class: 'prr-none' }, 'The conventions could not be loaded' + (conventions.note ? ': ' + conventions.note : '.')), again);
    }
    const rows = (data.checks || []).map((c) => {
      const side = c.state === 'ran' ? count((c.titles || []).length) : c.state === 'skipped' ? 'Not run' : 'Not checked';
      return row(c.name, side, [c.note], c.titles);
    });
    const files = filesRow(data.files || {});
    if (files) rows.push(files);
    wrap.append(rows.length ? el('ul', { class: 'prr-checked' }, ...rows) : el('p', { class: 'prr-none' }, 'This review does not say what was checked.'));
    if (conventions.state === 'none') wrap.append(el('p', { class: 'prr-none' }, NONE));
    return wrap;
  }

  UI.checksList = { build, CSS };
})(typeof self !== 'undefined' ? self : globalThis);
