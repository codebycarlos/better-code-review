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
  const field = (words, control, hint) => node('label', {}, words, control, ...(hint ? [node('small', {}, hint)] : []));

  async function ask(given) {
    const select = node('select', { name: 'editor' }, ...Object.entries(EDITOR.EDITORS).map(([value, one]) => node('option', { value }, value === 'custom' ? 'Another editor (custom link)' : one.name)));
    select.value = EDITOR.EDITORS[given.editor] ? given.editor : 'vscode';
    const link = node('input', { type: 'text', name: 'link', spellcheck: 'false', autocomplete: 'off', placeholder: 'myeditor://open?file={path}&line={line}' });
    link.value = given.link || '';
    const folder = node('input', { type: 'text', name: 'folder', spellcheck: 'false', autocomplete: 'off', placeholder: '/home/you/code/project' });
    folder.value = given.folder || '';
    const linkRow = field('Link pattern', link, '{path} is the file, {line} the line number.');
    const error = node('p', { class: 'error', role: 'alert' });
    const custom = () => { linkRow.hidden = select.value !== 'custom'; };
    select.addEventListener('change', () => { custom(); error.textContent = ''; });
    custom();
    const saved = await UI.confirm.ask({
      title: 'Open in your editor', confirmLabel: 'Save and open', mark: 'data-prr-editor-setup',
      content: node('div', { class: 'fields' }, field('Editor', select), linkRow,
        field('Folder of ' + given.repo + ' on this computer', folder, 'The full path. You can change both in Preferences.'), error),
      opener: given.opener, focus: given.editor ? folder : select,
      check: () => {
        error.textContent = (select.value === 'custom' && EDITOR.patternProblem(link.value)) || EDITOR.folderProblem(folder.value) || '';
        return !error.textContent;
      }
    });
    return saved ? { editor: select.value, link: link.value.trim(), folder: folder.value.trim() } : null;
  }

  UI.editorSetup = { ask };
})(self);
