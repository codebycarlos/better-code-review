// The link that opens a file of your copy of a repository in your editor. The path comes from a GitHub page, so it is checked
// and encoded here; the pattern and the folder come from Preferences.
(function (root) {
  'use strict';
  const EDITORS = {
    vscode: { name: 'VS Code', pattern: 'vscode://file{path}:{line}' },
    cursor: { name: 'Cursor', pattern: 'cursor://file{path}:{line}' },
    zed: { name: 'Zed', pattern: 'zed://file{path}:{line}' },
    jetbrains: { name: 'JetBrains', pattern: 'idea://open?file={path}&line={line}' },
    custom: { name: 'your editor', pattern: '' }
  };
  const DENIED = /^(javascript|data|file|vbscript|blob|about|http|https|chrome|chrome-extension):/i;

  function patternProblem(pattern) {
    const text = String(pattern || '').trim();
    if (!/^[a-z][a-z0-9+.-]+:/i.test(text)) return 'Start the link with your editor\'s own name, such as myeditor://';
    if (DENIED.test(text)) return 'This kind of link cannot be used. Start it with your editor\'s own name.';
    if (/[\s<>"'`\\]/.test(text)) return 'The link cannot hold spaces, quotes or backslashes.';
    if (!text.includes('{path}')) return 'Put {path} where the file goes.';
    return '';
  }

  const clean = (folder) => String(folder || '').trim().replace(/\\/g, '/').replace(/\/+$/, '');
  function folderProblem(folder) {
    const text = clean(folder);
    if (!/^(\/|[A-Za-z]:(\/|$))/.test(text)) return 'Give the full path of the folder, such as /home/you/code/project.';
    if (text.split('/').includes('..') || /[\u0000-\u001f]/.test(text)) return 'This folder path cannot be used.';
    return '';
  }

  const isInside = (path) => typeof path === 'string' && path.length > 0 && path.length <= 1000 && !/[\u0000-\u001f\\]/.test(path) &&
    path.split('/').every((part) => part !== '' && part !== '.' && part !== '..');
  // every part encoded; a Windows drive keeps its colon
  const encode = (path) => path.split('/').map((part, at) => (at < 2 && /^[A-Za-z]:$/.test(part) ? part : encodeURIComponent(part))).join('/');

  const nameOf = (editor) => (EDITORS[editor] ? EDITORS[editor].name : '');
  // What still has to be asked before a link can be made: true when the editor or this repository's folder is missing.
  function missing(settings, folder) {
    const editor = settings.editor;
    return !EDITORS[editor] || (editor === 'custom' && !!patternProblem(settings.link)) || !!folderProblem(folder);
  }

  function build({ editor, link, folder, path, line }) {
    if (!EDITORS[editor]) throw new Error('Choose your editor in Preferences.');
    const pattern = editor === 'custom' ? String(link || '').trim() : EDITORS[editor].pattern;
    const problem = patternProblem(pattern) || folderProblem(folder);
    if (problem) throw new Error(problem);
    if (!isInside(path)) throw new Error('This file path cannot be opened.');
    let base = clean(folder);
    if (base[0] !== '/') base = '/' + base;
    const full = encode(base + '/' + path);
    const at = Number.isInteger(line) && line > 0 ? line : 1;
    return pattern.replace(/\{path\}|\{line\}/g, (word) => (word === '{path}' ? full : String(at)));
  }

  root.PRR_EDITOR = { EDITORS, patternProblem, folderProblem, missing, nameOf, build };
})(self);
