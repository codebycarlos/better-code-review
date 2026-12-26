// The extension's own settings, in chrome.storage.local, and the AI review prompt: its check and how it is filled in.
(function (root) {
  'use strict';
  const KEY = 'prr.settings';
  const PROMPT = 'Please do a PR review of {{pr_url}}';
  const LIMIT = 4000;
  // A placeholder, or the same text after a backslash, which is sent as written without it.
  const TOKEN = /(\\?)\{\{ *([A-Za-z0-9_-]+) *\}\}/g;


  function error(prompt) {
    const text = String(prompt ?? '');
    if (!text.trim()) return 'The prompt is empty. Write one, or select Reset to default.';
    if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(text)) return 'The prompt has a hidden character that cannot be sent. Retype that part.';
    const names = [...text.matchAll(TOKEN)].filter((m) => !m[1]).map((m) => m[2]);
    const unknown = names.find((name) => name !== 'pr_url');
    if (unknown) return '{{' + unknown + '}} is not a placeholder. The only one is {{pr_url}}. To send it as plain text, write \\{{' + unknown + '}}.';
    if (!names.length) {
      const single = /(^|[^{\\$]){pr_url}(?!})/.test(text) ? ' {pr_url} needs two braces on each side.' : '';
      return 'Add {{pr_url}}, so the reviewer knows which pull request to review. Select Insert PR link.' + single;
    }
    if (text.length > LIMIT) return 'The prompt is too long by ' + (text.length - LIMIT) + ' characters. Shorten it, then save.';
    if (text.trimStart().startsWith('/')) return 'The prompt cannot start with /. Start with a word.';
    return '';
  }

  // All placeholders in one pass, so nothing in the address is read again.
  function render(prompt, url) {
    return String(prompt).replace(TOKEN, (whole, escaped, name) => (escaped ? whole.slice(1) : name === 'pr_url' ? url : whole));
  }

  // 'owner/repo' in lower case -> the folder of your copy of it
  const folders = (held) => Object.fromEntries(Object.entries(held && typeof held === 'object' ? held : {}).filter(([, value]) => typeof value === 'string'));

  function read() {
    return new Promise((resolve) => {
      chrome.storage.local.get(KEY, (got) => {
        const held = (got && got[KEY]) || {};
        const str = (value, other) => (typeof value === 'string' ? value : other);
        resolve({ prompt: str(held.prompt, PROMPT), editor: str(held.editor, ''), link: str(held.link, ''), folders: folders(held.folders),
          sounds_like: str(held.sounds_like, ''), improve: held.improve !== false, ask: held.ask !== false,
          draft_reply: held.draft_reply !== false, check_ai: held.check_ai !== false,
          walkthrough: held.walkthrough !== false, picture: held.picture !== false });
      });
    });
  }

  // Only what was chosen is held, so an import can tell a preference that was set from a default.
  function write(changes) {
    return new Promise((resolve, reject) => {
      chrome.storage.local.get(KEY, (got) => {
        const held = Object.assign({}, got && got[KEY], changes);
        chrome.storage.local.set({ [KEY]: held }, () => {
          const err = chrome.runtime.lastError;
          if (err) reject(new Error(err.message)); else resolve();
        });
      });
    });
  }

  // The pull requests whose walkthrough is folded, newest last
  const FOLDED = 'prr.walkthrough.folded';
  async function foldedWalkthroughs() {
    try { const got = await chrome.storage.local.get(FOLDED); return Array.isArray(got[FOLDED]) ? got[FOLDED] : []; } catch (e) { return []; }
  }

  async function foldWalkthrough(key, folded) {
    const rest = (await foldedWalkthroughs()).filter((held) => held !== key);
    try { await chrome.storage.local.set({ [FOLDED]: (folded ? rest.concat(key) : rest).slice(-200) }); } catch (e) { /* kept for this page only */ }
  }

  // Whether you last shut a convention box under a comment: the next ones are drawn the same way
  const SHUT = 'prr.convention.shut';
  async function conventionShut() {
    try { return (await chrome.storage.local.get(SHUT))[SHUT] === true; } catch (e) { return false; }
  }
  async function foldConvention(shut) {
    try { await chrome.storage.local.set({ [SHUT]: !!shut }); } catch (e) { /* kept for this page only */ }
  }

  const DEFAULTS = { prompt: PROMPT, editor: '', link: '', sounds_like: '', improve: true, ask: true, draft_reply: true, check_ai: true, walkthrough: true, picture: true };

  root.PRR_SETTINGS = { KEY, DEFAULTS, PROMPT, LIMIT, error, render, read, write, foldedWalkthroughs, foldWalkthrough, conventionShut, foldConvention };
})(self);
