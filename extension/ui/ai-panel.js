// The boxes under a comment for Improve with AI and Ask AI. Pure builders: each draws the state it is given and reports what was
// typed and pressed. An answer is put on the page as text nodes, never as HTML.
// improve(state, on) and ask(state, on) -> an element. The states are written beside each builder.
(function (root) {
  'use strict';
  const UI = (root.PRRUI = root.PRRUI || {});
  if (UI.aiPanel) return;
  const { el, icon, id } = UI.kit;

  const press = (label, at, run, kind, more) => {
    const button = el('button', Object.assign({ type: 'button', class: 'prr-button prr-button-small' + (kind ? ' prr-button-' + kind : ''), 'data-at': at }, more), label);
    button.addEventListener('click', () => run());
    return button;
  };

  function head(title, titleId, note, on) {
    const close = el('button', { type: 'button', class: 'prr-button prr-button-small prr-button-icon prr-button-quiet', 'aria-label': 'Close', 'data-at': 'close' }, icon('x'));
    close.addEventListener('click', () => on.close());
    return el('div', { class: 'prr-note-head' }, el('span', { class: 'prr-head-words' }, el('strong', { id: titleId }, title), note ? el('span', { class: 'prr-muted prr-help' }, note) : null),
      el('span', { class: 'prr-head-end' }, close));
  }

  function copyButton(text, on) {
    const button = el('button', { type: 'button', class: 'prr-button prr-button-small prr-button-icon prr-button-quiet', 'aria-label': 'Copy', 'data-at': 'copy' }, icon('copy'));
    button.addEventListener('click', async () => {
      const done = await on.copy(text());
      button.replaceChildren(icon(done ? 'check' : 'alert'));
      button.setAttribute('aria-label', done ? 'Copied' : UI.notice.WORDS.copy);
      setTimeout(() => { button.replaceChildren(icon('copy')); button.setAttribute('aria-label', 'Copy'); }, 1500);
    });
    return button;
  }

  // one text input and its button, which Enter presses too
  function line({ label, placeholder, value, at, go, typed, submit, blocked }) {
    const input = el('input', { type: 'text', class: 'prr-input', 'aria-label': label, placeholder, 'data-at': at, autocomplete: 'off', maxlength: '2000' });
    input.value = value || '';
    input.addEventListener('input', () => typed(input.value));
    const button = el('button', { type: 'submit', class: 'prr-button prr-button-small', 'data-at': at + '-go', 'aria-disabled': blocked ? 'true' : null }, go);
    const form = el('form', { class: 'prr-line' }, input, button);
    form.addEventListener('submit', (event) => { event.preventDefault(); if (!blocked) submit(); });
    return form;
  }

  const working = (words, on) => el('div', { class: 'prr-working' }, el('span', { class: 'prr-spinner', 'aria-hidden': 'true' }),
    el('span', {}, words), press('Cancel', 'cancel', on.cancel));

  function problem(held, on) {
    const labels = { retry: 'Try again', update: 'Try again', improve: 'Improve with AI', copy: 'Copy' };
    return UI.notice.build({ tone: held.tone, text: held.text, action: held.button ? { label: labels[held.button], onSelect: () => on[held.button]() } : null }).root;
  }

  // {instruction, running, text, fresh, problem: {tone, text, button}, updated: {message}, sending}
  function improve(state, on) {
    const titleId = id('prr-ai');
    const box = el('div', { class: 'prr-note prr-ai', role: 'group', 'aria-labelledby': titleId });
    const suggested = state.text != null && !state.updated;
    const title = suggested ? 'AI suggestion' : 'Improve this comment';
    box.append(head(title, titleId, suggested ? 'Your comment has not changed yet' : '', on));
    if (state.updated) {
      box.append(el('div', { class: 'prr-working prr-done' }, icon('check'), el('span', { role: 'status' }, state.updated.said || (state.updated.message ? 'Comment updated.' : 'Comment updated. Still pending.')),
        state.updated.undo ? press('Undo', 'undo', on.undo, 'quiet', { 'aria-disabled': state.sending ? 'true' : null }) : null));
      box.append(el('p', { class: 'prr-muted prr-help' }, state.updated.message || 'Reload the page to see it on GitHub.'));
      if (state.problem) box.append(problem(state.problem, on));
      return box;
    }
    if (state.problem) box.append(problem(state.problem, on));
    const instruct = (go) => line({ label: 'Tell the AI what to change', placeholder: 'For example: friendlier', value: state.instruction,
      at: 'instruction', go, typed: on.instruction, submit: on.start, blocked: state.running });
    if (suggested) {
      const editor = UI.textbox.build({ labelledby: titleId, value: state.text });
      editor.field.rows = 3;
      editor.field.dataset.at = 'suggestion';
      editor.field.addEventListener('input', () => on.text(editor.field.value));
      box.append(editor.root);
      if (state.fresh != null) {
        box.append(el('div', { class: 'prr-fresh' }, el('strong', {}, 'A new suggestion'), written(state.fresh), press('Use this suggestion', 'fresh', on.useFresh)));
      }
      if (state.running) box.append(working('AI is writing a suggestion. You can carry on.', on));
      box.append(instruct('Try again'));
      box.append(el('div', { class: 'prr-actions' }, press('Update comment', 'update', on.update, 'primary', { 'aria-disabled': state.sending ? 'true' : null })));
    } else if (state.running) box.append(working('AI is writing a suggestion. You can carry on.', on));
    else box.append(instruct('Improve with AI'));
    return box;
  }

  // the text drawn as written, then each checked reference in parts [string | {text, href}] made a link
  function written(text, parts) {
    const out = UI.markdown(text);
    out.classList.add('prr-answer');
    (parts || []).forEach((part) => { if (typeof part !== 'string') link(out, part); });
    return out;
  }

  function link(root, part) {
    // not the start of a longer number
    const find = new RegExp(part.text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?!\\d)');
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walk.nextNode(); node; node = walk.nextNode()) {
      const at = node.data.search(find);
      if (at < 0 || node.parentElement.closest('a')) continue;
      const found = node.splitText(at);
      found.splitText(part.text.length);
      found.replaceWith(el('a', { href: part.href, target: '_blank', rel: 'noopener noreferrer' }, part.text));
      return;
    }
  }

  // {question, running, asked, problem, answers: [{question, answer, parts, unchecked}]}
  function ask(state, on) {
    const titleId = id('prr-ai');
    const box = el('div', { class: 'prr-note prr-ai', role: 'group', 'aria-labelledby': titleId });
    box.append(head('Ask AI about this comment', titleId, '', on));
    (state.answers || []).forEach((one, at) => {
      const copy = copyButton(() => one.answer, on);
      copy.dataset.at = 'copy-' + at;
      box.append(el('div', { class: 'prr-qa' }, el('div', { class: 'prr-note-head' }, el('strong', {}, one.question), copy), written(one.answer, one.parts),
        one.unchecked ? el('p', { class: 'prr-muted prr-help' }, one.unchecked === 1 ? 'One reference could not be checked.' : 'Some references could not be checked.') : null));
    });
    if (state.running) box.append(el('div', { class: 'prr-qa' }, state.asked ? el('strong', {}, state.asked) : null, working('AI is writing an answer. You can carry on.', on)));
    if (state.problem) box.append(problem(state.problem, on));
    box.append(line({ label: 'Your question', placeholder: (state.answers || []).length ? 'Ask a further question' : 'Ask about this comment or its code', value: state.question,
      at: 'question', go: 'Ask AI', typed: on.question, submit: on.ask, blocked: state.running }));
    return box;
  }

  // The field being typed in stays the same element from one drawing to the next, so the cursor does not move.
  // `fresh` is the drawing about to be shown; `changed` says that its text is new and replaces what is in the field.
  function keep(old, fresh, owner, changed) {
    const by = (field) => field.dataset.at;
    const had = new Map();
    old.querySelectorAll('input, textarea').forEach((field) => had.set(by(field), field));
    fresh.querySelectorAll('input, textarea').forEach((field) => {
      const was = had.get(by(field));
      field.prrOwner = owner;
      field.prrBuilt = field.value;
      if (!was || was.prrOwner !== owner) return;
      if (changed(was, field)) was.value = field.value;
      was.prrBuilt = field.prrBuilt;
      was.readOnly = field.readOnly;
      was.placeholder = field.placeholder;
      // a text box moves whole: its Write and Preview tabs belong to the old field
      const editor = was.closest('.prr-editor');
      const label = field.getAttribute('aria-labelledby');
      if (label) was.setAttribute('aria-labelledby', label);
      const note = field.getAttribute('aria-describedby');
      if (note) was.setAttribute('aria-describedby', note);
      if (editor) field.closest('.prr-editor').replaceWith(editor);
      else field.replaceWith(was);
    });
  }

  UI.aiPanel = { improve, ask, keep };
})(self);
