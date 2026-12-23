// The actions of a pending comment that holds a finding: Copy prompt to address, Note for the AI review, Open in <editor> and Show reason.
// content/menu.js puts them in GitHub's own three-dot menu of the comment; what they show goes under the comment (content/under.js).
(function (PRR) {
  'use strict';
  if (PRR.actions) return;
  const D = PRR.decorate;
  const U = PRR.under;
  const C = PRR.anchors.comments;
  const OP = PRR.contract.op;
  const MESSAGE = 'content.op';
  const NOTE_MAX = 4000;
  const A = (PRR.actions = { MESSAGE, editor: '' });

  const E = self.PRRUI.errors;
  const R = self.PRRUI.reason;
  A.words = (reply) => E.words(reply);

  A.ask = async function (op, fields, type) {
    try {
      const reply = await chrome.runtime.sendMessage({ v: PRR.contract.version, type: type || MESSAGE, op, fields });
      return reply ? reply : { ok: false, state: 'host-error', detail: 'The extension sent no reply.' };
    } catch (e) { return { ok: false, state: 'host-error', detail: 'The extension was reloaded. Reload this page.' }; }
  };

  // Each request names the review the finding belongs to, which is an earlier one for a comment an earlier review added.
  async function askAbout(op, f, more) {
    const review = D.reviewOf(f);
    const reply = await A.ask(op, Object.assign({ review_id: review ? review.id : '', finding_id: f.id }, more));
    if (!reply.ok) throw Object.assign(new Error(reply.state), { words: A.words(reply) });
    return reply;
  }
  const fail = (comment, err) => U.say(comment, (err || {}).words || E.UNKNOWN, true);

  // The editor's name for the menu, from the Editor setting (read once for the page). An editor this list does not know is "editor".
  const EDITORS = { zed: 'Zed', code: 'VS Code', 'code-insiders': 'VS Code Insiders', codium: 'VSCodium', cursor: 'Cursor', subl: 'Sublime Text', idea: 'IntelliJ IDEA', 'nvim-qt': 'Neovim' };
  let asked = null;
  A.learnEditor = function () {
    if (asked) return asked;
    asked = self.PRR_SETTINGS.read().then((held) => {
      A.editor = EDITORS[held.editor] || '';
      document.documentElement.dataset.prrEditor = A.editor || 'editor';       // what the menu calls the editor, for diagnostics
      if (A.editor && PRR.menu) PRR.menu.refresh();
    }, () => { document.documentElement.dataset.prrEditor = 'editor'; });
    return asked;
  };
  PRR.hooks.found.push(() => { A.learnEditor(); });

  // The prompt for the comment as GitHub holds it now: the helper's reading of it, else what the page holds.
  async function promptNow(f, comment) {
    const saved = String((await askAbout(OP.PROMPT_TEXT, f, {})).text);
    const review = D.reviewOf(f);
    let body = '';
    try {
      const now = await D.pendingNow(review ? review.id : '');
      const mine = now.comments.concat(now.others).find((c) => comment.id && String(c.comment_id) === comment.id);
      body = mine && typeof mine.body === 'string' ? mine.body : '';
    } catch (e) { /* the page still holds the comment */ }
    return D.promptWith(f, saved, body || C.raw(comment) || C.drawnText(comment));
  }

  function copyPrompt(f, comment) {
    return { key: 'prompt', label: 'Copy prompt to address', icon: 'copy', run: async () => {
      try {
        await D.toClipboard(promptNow(f, comment));
        U.say(comment, 'Copied. Paste it into your AI tool.');
      } catch (err) { fail(comment, err); }
    } };
  }

  function openInEditor(f, comment) {
    if (!f.path) return null;
    return { key: 'editor', label: 'Open in ' + (A.editor || 'editor'), icon: 'code', run: async () => {
      try {
        await askAbout(OP.OPEN_EDITOR, f, f.line ? { path: f.path, line: f.line } : { path: f.path });
        U.say(comment, 'Opened in ' + (A.editor || 'your editor'));
      } catch (err) { fail(comment, err); }
    } };
  }

  // What is known about each finding's note: {has, text, loaded}. A note is kept by the helper on this machine.
  const notes = new Map();
  const noteKey = (f) => { const review = D.reviewOf(f); return (review ? review.id : '') + '\n' + f.id; };
  const noteOf = (f) => { const key = noteKey(f); if (!notes.has(key)) notes.set(key, { has: false, text: '', loaded: false, loading: null }); return notes.get(key); };
  function loadNote(f) {
    const note = noteOf(f);
    if (note.loaded) return Promise.resolve(note);
    note.loading = note.loading || askAbout(OP.NOTE, f, {}).then((reply) => {
      note.text = String(reply.note || '');
      note.has = note.text.trim() !== '';
      note.loaded = true;
      if (note.has && PRR.menu) PRR.menu.refresh();
      return note;
    }).finally(() => { note.loading = null; });
    return note.loading;
  }

  function notePanel(f, comment) {
    const note = noteOf(f);
    const wrap = PRR.el('div', 'note');
    const label = PRR.el('label', 'note-label', 'Note for the AI review');
    const area = PRR.el('textarea', 'note-text');
    area.id = 'note-' + String(f.id).replace(/[^A-Za-z0-9_-]/g, '');
    label.htmlFor = area.id;
    area.rows = 3;
    area.maxLength = NOTE_MAX;
    const save = PRR.el('button', 'btn primary save', 'Save note');
    const cancel = PRR.el('button', 'btn cancel', 'Cancel');
    save.type = cancel.type = 'button';
    const bar = PRR.el('div', 'bar');
    bar.append(save, cancel);
    wrap.append(label, area, PRR.el('p', 'note-help', 'Kept on this machine. It is added to Copy prompt to address and never posted to GitHub.'), bar);
    let saving = false;
    const store = async (e) => {
      if (!e.isTrusted || saving) return;
      saving = true;
      save.setAttribute('aria-disabled', 'true');
      try {
        const reply = await askAbout(OP.NOTE, f, { text: area.value });
        note.text = String(reply.note || '');
        note.has = note.text.trim() !== '';
        note.loaded = true;
        U.close(comment, 'note', true);
        U.say(comment, note.has ? 'Note saved' : 'Note removed');
        if (PRR.menu) PRR.menu.refresh();
      } catch (err) { fail(comment, err); } finally { saving = false; save.removeAttribute('aria-disabled'); }
    };
    save.addEventListener('click', store);
    area.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); store(e); } });
    cancel.addEventListener('click', (e) => { if (e.isTrusted) { area.value = note.text; U.close(comment, 'note', true); } });
    wrap.prrArea = area;
    return wrap;
  }

  function noteFor(f, comment) {
    const note = noteOf(f);
    if (!note.loaded && !note.loading) loadNote(f).catch(() => {});          // so the menu can say Edit note the next time it draws
    return { key: 'note', label: note.has ? 'Edit note' : 'Note for the AI review', icon: 'comment', run: async (ctx) => {
      let body = null;
      const panel = U.open(comment, 'note', { title: 'Note for the AI review', build: () => (body = notePanel(f, comment)) });
      const area = panel.querySelector('textarea');
      ctx.afterClose(() => area.focus());
      if (!body) return;                                                    // opened before: what was typed is still there
      try { const known = await loadNote(f); if (!area.value) area.value = known.text; } catch (err) { fail(comment, err); }
    } };
  }

  A.reason = function (f, comment) {
    const review = D.reviewOf(f);
    return R.model(f, { title: review ? review.title : '', anchored: C.lineText(comment) });
  };

  function showReason(f, comment) {
    const reason = A.reason(f, comment);
    if (!reason.show) return null;
    const open = U.isOpen(comment, 'reason');
    return { key: 'reason', label: open ? 'Hide reason' : 'Show reason', icon: 'info', run: (ctx) => {
      if (U.isOpen(comment, 'reason')) { U.close(comment, 'reason', false); return; }
      const panel = U.open(comment, 'reason', { label: R.REGION, build: (_, on) => R.build(reason, { close: on.close, icon: E.icon }) });
      R.fit(panel);
      ctx.afterClose(() => panel.focus());
    } };
  }

  // The items of one comment's menu, in order. Other modules add theirs through PRR.hooks.actions: fn(finding, comment) -> item or null.
  // An item is {key, label, icon, disabled, run(ctx)}; ctx.afterClose(fn) runs fn once GitHub's menu has closed and given focus back.
  A.items = function (hit) {
    const f = hit.finding, comment = hit.comment;
    const own = [copyPrompt(f, comment), noteFor(f, comment), openInEditor(f, comment), showReason(f, comment)];
    const more = PRR.hooks.actions.map((fn) => { try { return fn(f, comment); } catch (e) { return null; } });
    return own.concat(more).filter(Boolean);
  };
})(self.PRR);
