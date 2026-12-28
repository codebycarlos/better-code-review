// The private note on a comment, in a box like GitHub's own without the formatting bar.
// build({ text, error, copy }, { save(text) -> true | false | the words to show, close(), cancel(button) }); copy: the comment has Copy prompt.
// field.defaultValue is the text the box was given, so a changed box can be told from an untouched one.
// line({ unsaved, text }, { edit() }) stands for a note while its box is closed: a box like a comment, with a header bar.
interface PrrNoteData { text?: string | null; error?: unknown; copy?: unknown }
interface PrrNoteOn { save(text: string): boolean | string | Promise<boolean | string>; close(): void; cancel(button: HTMLButtonElement): void }
interface PrrPrivateNote {
  build(data: PrrNoteData, on: PrrNoteOn): { root: HTMLElement; field: HTMLTextAreaElement };
  line(data: { unsaved?: boolean; text?: string | null }, on: { edit(): void }): HTMLElement;
}
interface PrrUi { privateNote: PrrPrivateNote }

(function (root: typeof globalThis) {
  'use strict';
  const UI = (root.PRRUI = root.PRRUI || {});
  if (UI.privateNote) return;
  const { el, icon, button, id } = UI.kit;

  function build(data: PrrNoteData, on: PrrNoteOn) {
    const titleId = id('prr-note');
    const helpId = id('prr-note-help');
    const editor = UI.textbox.build({ labelledby: titleId, describedby: helpId, placeholder: 'Note', value: data.text });
    const field = editor.field;
    field.defaultValue = field.value;

    const failed = el('div', {});
    const fail = (words?: string) => failed.replaceChildren(UI.notice.build({ text: words || UI.notice.WORDS.note }).root);
    const close = el('button', { type: 'button', class: 'prr-button prr-button-small prr-button-icon prr-button-quiet', 'aria-label': 'Close private note' }, icon('x'));
    const cancel = el('button', { type: 'button', class: 'prr-button prr-button-small' }, 'Cancel');
    const save = el('button', { type: 'button', class: 'prr-button prr-button-small prr-button-primary' }, 'Save note');
    close.addEventListener('click', () => on.close());
    cancel.addEventListener('click', () => on.cancel(cancel));
    save.addEventListener('click', async () => {
      failed.replaceChildren();
      const length = field.value.length;
      // trying again would never work, so say what would
      if (length > 4000) { fail('Notes can be up to 4,000 characters. This one is ' + length.toLocaleString('en-GB') + '.'); return; }
      const done = await Promise.resolve(on.save(field.value)).catch(() => false);
      if (done !== true) fail(done as string);
    });
    if (data.error) fail();

    const box = el('section', { class: 'prr-note prr-private', 'aria-labelledby': titleId },
      el('div', { class: 'prr-note-head prr-private-head' }, icon('lock'), el('strong', { id: titleId }, 'Private note'), close),
      editor.root,
      el('p', { class: 'prr-muted prr-help', id: helpId }, 'Saved in this browser, never posted to GitHub.' + (data.copy ? ' To show an AI agent, use Copy prompt on this comment and paste it in.' : '')),
      failed, el('div', { class: 'prr-actions' }, cancel, save));
    return { root: box, field };
  }

  function line(data: { unsaved?: boolean; text?: string | null }, on: { edit(): void }) {
    const titleId = id('prr-note');
    const edit = button(icon('pencil'), { 'data-act': 'note', 'aria-label': 'Edit note' }, 'small', 'icon', 'quiet');
    edit.addEventListener('click', () => on.edit());
    // the tooltip says what the button's name already says, so it is hidden from screen readers
    const anchor = el('span', { class: 'prr-tip-anchor' }, edit, el('span', { class: 'prr-tip', 'aria-hidden': 'true' }, 'Edit note'));
    const hush = (on: boolean) => anchor.toggleAttribute('data-prr-hushed', on);
    anchor.addEventListener('keydown', (event) => { if (event.key === 'Escape') hush(true); });
    anchor.addEventListener('mouseleave', () => hush(false));
    edit.addEventListener('blur', () => hush(false));
    return el('div', { class: 'prr-saved', role: 'group', 'aria-labelledby': titleId },
      el('div', { class: 'prr-private-head' }, icon('lock'), el('strong', { id: titleId }, data.unsaved ? 'Private note, not saved' : 'Private note'), anchor),
      data.text ? el('p', { class: 'prr-note-text', tabindex: '0' }, data.text) : null);
  }

  UI.privateNote = { build, line };
})(self);
