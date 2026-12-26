// Asked the first time a file is opened in an editor: which editor, and where your copy of this repository is. It is the
// extension's one modal, with fields.
// Contract: PRRUI.editorSetup.ask({ repo, editor, link, folder, opener }) -> Promise<{ editor, link, folder } | null>
(function (root) {
  'use strict';
  const UI = (root.PRRUI = root.PRRUI || {});
  if (UI.editorSetup) return;
  const EDITOR = root.PRR_EDITOR;

  function node(tag, attrs, ...children) {
    const made = document.createElement(tag);
    Object.entries(attrs || {}).forEach(([name, value]) => made.setAttribute(name, value));
    made.append(...children);
    return made;
  }
  // a label, its control, a hint that describes it and its own error
  function field(words, control, hint) {
    const id = 'prr-editor-' + control.name;
    control.id = id;
    const note = hint ? node('small', { id: id + '-hint' }, hint) : null;
    const error = node('p', { class: 'error', id: id + '-error', role: 'alert' });
    const row = node('div', { class: 'field' }, node('label', { for: id }, words), control, ...(note ? [note] : []), error);
    const say = (problem) => {
      error.textContent = problem;
      const ids = [note && note.id, problem && error.id].filter(Boolean).join(' ');
      if (ids) control.setAttribute('aria-describedby', ids);
      else control.removeAttribute('aria-describedby');
      if (problem) control.setAttribute('aria-invalid', 'true');
      else control.removeAttribute('aria-invalid');
    };
    say('');
    return { row, control, say };
  }

  async function ask(given) {
    const select = node('select', { name: 'editor' }, ...Object.entries(EDITOR.EDITORS).map(([value, one]) => node('option', { value }, value === 'custom' ? 'Another editor (custom link)' : one.name)));
    select.value = EDITOR.EDITORS[given.editor] ? given.editor : 'vscode';
    const link = node('input', { type: 'text', name: 'link', spellcheck: 'false', autocomplete: 'off', placeholder: 'myeditor://open?file={path}&line={line}' });
    link.value = given.link || '';
    const folder = node('input', { type: 'text', name: 'folder', spellcheck: 'false', autocomplete: 'off', placeholder: '/home/you/code/project' });
    folder.value = given.folder || '';
    const linkRow = field('Link that opens a file', link, 'Write {path} where the file goes and {line} where the line number goes.');
    const folderRow = field('Folder of ' + given.repo + ' on this computer', folder, 'The full path. You can change these in Preferences.');
    const custom = () => { linkRow.row.hidden = select.value !== 'custom'; };
    select.addEventListener('change', () => { custom(); linkRow.say(''); folderRow.say(''); });
    custom();
    const saved = await UI.confirm.ask({
      title: 'Open in your editor', confirmLabel: 'Save and open', mark: 'data-prr-editor-setup',
      content: node('div', { class: 'fields' }, field('Editor', select).row, linkRow.row, folderRow.row),
      opener: given.opener, focus: given.editor ? folder : select,
      check: () => {
        const found = [[linkRow, select.value === 'custom' ? EDITOR.patternProblem(link.value) : ''], [folderRow, EDITOR.folderProblem(folder.value)]];
        found.forEach(([one, problem]) => one.say(problem || ''));
        const bad = found.find(([, problem]) => problem);
        if (bad) bad[0].control.focus();
        return !bad;
      }
    });
    return saved ? { editor: select.value, link: link.value.trim(), folder: folder.value.trim() } : null;
  }

  UI.editorSetup = { ask };
})(self);
