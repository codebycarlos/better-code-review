// The link that opens a file of your copy of a repository in your editor. The path comes from a GitHub page, so it is checked
// and encoded here; the pattern and the folder come from Preferences.
type PrrEditorKey = 'vscode' | 'cursor' | 'zed' | 'jetbrains' | 'custom';
interface PrrEditorTarget { editor: string; link?: string; folder?: unknown; path?: unknown; line?: unknown }
declare var PRR_EDITOR: {
  EDITORS: Record<PrrEditorKey, { name: string; pattern: string }>;
  patternProblem(pattern: unknown): string;
  folderProblem(folder: unknown): string;
  missing(settings: { editor: string; link?: string }, folder: unknown): boolean;
  nameOf(editor: string): string;
  build(target: PrrEditorTarget): string;
};
(function (root: typeof globalThis) {
  'use strict';
  const EDITORS: Record<PrrEditorKey, { name: string; pattern: string }> = {
    vscode: { name: 'VS Code', pattern: 'vscode://file{path}:{line}' },
    cursor: { name: 'Cursor', pattern: 'cursor://file{path}:{line}' },
    zed: { name: 'Zed', pattern: 'zed://file{path}:{line}' },
    jetbrains: { name: 'JetBrains', pattern: 'idea://open?file={path}&line={line}' },
    custom: { name: 'your editor', pattern: '' }
  };
  const DENIED = /^(javascript|data|file|vbscript|blob|about|http|https|chrome|chrome-extension):/i;

  function patternProblem(pattern: unknown) {
    const text = String(pattern || '').trim();
    if (!/^[a-z][a-z0-9+.-]+:/i.test(text)) return 'Start the link with your editor\'s own name, such as myeditor://';
    if (DENIED.test(text)) return 'This kind of link cannot be used. Start it with your editor\'s own name.';
    if (/[\s<>"'`\\]/.test(text)) return 'The link cannot hold spaces, quotes or backslashes.';
    if (!text.includes('{path}')) return 'Put {path} where the file goes.';
    return '';
  }

  const clean = (folder: unknown) => String(folder || '').trim().replace(/\\/g, '/').replace(/\/+$/, '');
  function folderProblem(folder: unknown) {
    const text = clean(folder);
    if (!/^(\/|[A-Za-z]:(\/|$))/.test(text)) return 'Give the full path of the folder, such as /home/you/code/project.';
    if (text.split('/').includes('..') || /[\u0000-\u001f]/.test(text)) return 'This folder path cannot be used.';
    return '';
  }

  const isInside = (path: unknown): path is string => typeof path === 'string' && path.length > 0 && path.length <= 1000 && !/[\u0000-\u001f\\]/.test(path) &&
    path.split('/').every((part) => part !== '' && part !== '.' && part !== '..');
  // every part encoded; a Windows drive keeps its colon
  const encode = (path: string) => path.split('/').map((part, at) => (at < 2 && /^[A-Za-z]:$/.test(part) ? part : encodeURIComponent(part))).join('/');

  const nameOf = (editor: string) => (EDITORS[editor as PrrEditorKey] ? EDITORS[editor as PrrEditorKey].name : '');
  // What still has to be asked before a link can be made: true when the editor or this repository's folder is missing.
  function missing(settings: { editor: string; link?: string }, folder: unknown) {
    const editor = settings.editor;
    return !EDITORS[editor as PrrEditorKey] || (editor === 'custom' && !!patternProblem(settings.link)) || !!folderProblem(folder);
  }

  function build({ editor, link, folder, path, line }: PrrEditorTarget) {
    if (!EDITORS[editor as PrrEditorKey]) throw new Error('Choose your editor in Preferences.');
    const pattern = editor === 'custom' ? String(link || '').trim() : EDITORS[editor as PrrEditorKey].pattern;
    const problem = patternProblem(pattern) || folderProblem(folder);
    if (problem) throw new Error(problem);
    if (!isInside(path)) throw new Error('This file path cannot be opened.');
    let base = clean(folder);
    if (base[0] !== '/') base = '/' + base;
    const full = encode(base + '/' + path);
    const at = Number.isInteger(line) && (line as number) > 0 ? line as number : 1;
    return pattern.replace(/\{path\}|\{line\}/g, (word) => (word === '{path}' ? full : String(at)));
  }

  root.PRR_EDITOR = { EDITORS, patternProblem, folderProblem, missing, nameOf, build };
})(self);
