// The private note on a comment, in a box like GitHub's own without the formatting bar.
// build({ text, error }, { save(text) -> true | false, close() })
(function (root) {
  'use strict';
  const UI = (root.PRRUI = root.PRRUI || {});
  if (UI.privateNote) return;
  const { el, icon, id, announcer } = UI.kit;

  function build(data, on) {
    const titleId = id('prr-note');
    const helpId = id('prr-note-help');
    const field = el('textarea', { class: 'prr-textarea', 'aria-labelledby': titleId, 'aria-describedby': helpId, placeholder: 'Note' });
    field.value = data.text || '';
    const preview = el('div', { class: 'prr-preview', hidden: true });
    const tab = (name, selected) => el('button', { type: 'button', role: 'tab', class: 'prr-tab', 'aria-selected': String(selected), tabindex: selected ? '0' : '-1' }, name);
    const tabs = [tab('Write', true), tab('Preview', false)];
    function choose(at) {
      tabs.forEach((button, i) => { button.setAttribute('aria-selected', String(i === at)); button.tabIndex = i === at ? 0 : -1; });
      field.hidden = at === 1;
      preview.hidden = at === 0;
      preview.textContent = field.value.trim() || 'Nothing to preview';
    }
    tabs.forEach((button, i) => {
      button.addEventListener('click', () => choose(i));
      button.addEventListener('keydown', (event) => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        event.preventDefault();
        choose(1 - i);
        tabs[1 - i].focus();
      });
    });

    const said = announcer();
    const failed = el('div', {});
    const fail = () => failed.replaceChildren(UI.notice.build({ text: UI.notice.WORDS.note }).root);
    const close = el('button', { type: 'button', class: 'prr-button prr-button-icon prr-button-quiet', 'aria-label': 'Close private note' }, icon('x'));
    const cancel = el('button', { type: 'button', class: 'prr-button' }, 'Cancel');
    const save = el('button', { type: 'button', class: 'prr-button prr-button-primary' }, 'Save note');
    close.addEventListener('click', () => on.close());
    cancel.addEventListener('click', () => on.close());
    save.addEventListener('click', async () => {
      failed.replaceChildren();
      const done = await Promise.resolve(on.save(field.value)).catch(() => false);
      if (done) said.say('Note saved'); else fail();
    });
    if (data.error) fail();

    const box = el('section', { class: 'prr-note', 'aria-labelledby': titleId },
      el('div', { class: 'prr-note-head' }, el('strong', { id: titleId }, 'Private note'), el('span', { class: 'prr-muted' }, 'Only you see this'), close),
      el('div', { class: 'prr-editor' }, el('div', { class: 'prr-tabs', role: 'tablist' }, ...tabs), el('div', { class: 'prr-editor-body' }, field, preview)),
      el('p', { class: 'prr-muted prr-help', id: helpId }, 'Included when you use Copy prompt on this comment.'),
      failed, el('div', { class: 'prr-actions' }, cancel, save), said.node);
    return { root: box, field };
  }

  UI.privateNote = { build };
})(self);
