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
    const editor = UI.textbox.build({ labelledby: titleId, describedby: helpId, placeholder: 'Note', value: data.text });
    const field = editor.field;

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
      editor.root,
      el('p', { class: 'prr-muted prr-help', id: helpId }, 'Included when you use Copy prompt on this comment.'),
      failed, el('div', { class: 'prr-actions' }, cancel, save), said.node);
    return { root: box, field };
  }

  UI.privateNote = { build };
})(self);
