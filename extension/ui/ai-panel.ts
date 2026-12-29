// The boxes under a comment for Improve with AI and Ask AI. Pure builders: each draws the state it is given and reports what was
// typed and pressed. An answer is put on the page as text nodes, never as HTML.
// improve(state, on) and ask(state, on) -> an element. The states are written beside each builder.
interface PrrAiProblem { tone?: string; text: string; button?: 'retry' | 'update' | 'improve' | 'copy' | 'prefs' | null; ended?: boolean }
interface PrrAiImproveState {
  reply?: boolean;
  instruction?: string | null;
  running?: boolean;
  progress?: string | null;
  text?: string | null;
  fresh?: string | null;
  undo?: unknown;
  problem?: PrrAiProblem | null;
  updated?: { said: string; message: string } | null;
  sending?: boolean;
}
interface PrrAiAskState { question?: string | null; running?: boolean; asked?: string | null; problem?: PrrAiProblem | null; answers?: { question: string; answer: string }[] | null }
interface PrrAiCommonOn {
  close(): void;
  copy(text?: string): boolean | Promise<boolean>;
  cancel(): void;
  retry(): unknown;
  update(): unknown;
  improve(): unknown;
  prefs(): unknown;
}
interface PrrAiImproveOn extends PrrAiCommonOn {
  instruction(value: string): void;
  start(): void;
  text(value: string): void;
  useFresh(): void;
  undoFresh(): void;
}
interface PrrAiAskOn extends PrrAiCommonOn { question(value: string): void; ask(): void }
type PrrKeptField = (HTMLInputElement | HTMLTextAreaElement) & { prrOwner?: unknown; prrBuilt?: string };
interface PrrAiPanel {
  improve(state: PrrAiImproveState, on: PrrAiImproveOn): HTMLDivElement;
  ask(state: PrrAiAskState, on: PrrAiAskOn): HTMLDivElement;
  keep(old: Element, fresh: Element, owner: unknown, changed: (was: PrrKeptField, field: PrrKeptField) => unknown): void;
}
interface PrrUi { aiPanel: PrrAiPanel }

(function (root: typeof globalThis) {
  'use strict';
  const UI = (root.PRRUI = root.PRRUI || {});
  if (UI.aiPanel) return;
  const { el, icon, id } = UI.kit;

  const press = (label: string, at: string, run: () => unknown, kind?: string | null, more?: PrrAttrs) => {
    const button = UI.kit.button(label, { 'data-at': at, ...more }, 'small', ...(kind ? [kind as 'primary'] : []));
    button.addEventListener('click', () => run());
    return button;
  };

  function head(title: string, titleId: string, note: string, on: PrrAiCommonOn) {
    const close = UI.kit.button(icon('x'), { 'aria-label': 'Close', 'data-at': 'close' }, 'small', 'icon', 'quiet');
    close.addEventListener('click', () => on.close());
    return el('div', { class: 'prr-note-head' }, el('span', { class: 'prr-head-words' }, el('strong', { id: titleId }, title), note ? el('span', { class: 'prr-muted prr-help' }, note) : null),
      el('span', { class: 'prr-head-end' }, UI.kit.tip(close, 'Close')));
  }

  function copyButton(name: string, text: () => string, on: PrrAiCommonOn) {
    const button = UI.kit.button(icon('copy'), { 'aria-label': name, 'data-at': 'copy' }, 'small', 'icon', 'quiet');
    button.addEventListener('click', async () => {
      const done = await on.copy(text());
      button.replaceChildren(icon(done ? 'check' : 'alert'));
      button.setAttribute('aria-label', done ? 'Copied' : UI.notice.WORDS.copy);
      setTimeout(() => { button.replaceChildren(icon('copy')); button.setAttribute('aria-label', name); }, 1500);
    });
    return button;
  }

  // one text input and its button, which Enter presses too
  function line({ label, placeholder, value, at, go, typed, submit, blocked, shown }: { label: string; placeholder: string; value?: string | null; at: string; go: string; typed: (value: string) => void; submit: () => void; blocked?: boolean; shown?: boolean }) {
    const input = el('input', { type: 'text', class: 'prr-input', 'aria-label': shown ? null : label, placeholder, 'data-at': at, autocomplete: 'off' });
    input.value = value || '';
    input.addEventListener('input', () => typed(input.value));
    const button = UI.kit.button(go, { type: 'submit', 'data-at': at + '-go', 'aria-disabled': blocked ? 'true' : null }, 'small');
    // the label holds its field, so a field kept from the last drawing stays labelled
    const form = el('form', { class: 'prr-line' }, shown ? el('label', {}, el('span', {}, label), input) : input, button);
    form.addEventListener('submit', (event) => { event.preventDefault(); if (!blocked) submit(); });
    return form;
  }

  const working = (words: string, on: PrrAiCommonOn) => el('div', { class: 'prr-working' }, el('span', { class: 'prr-spinner', 'aria-hidden': 'true' }),
    el('span', {}, words), press('Stop', 'cancel', on.cancel));

  function problem(held: PrrAiProblem, on: PrrAiCommonOn) {
    const labels: Record<string, string> = { retry: 'Try again', update: 'Try again', improve: 'Improve with AI', copy: 'Copy', prefs: 'Open Preferences' };
    const press = async () => {
      const done = await on[held.button!]();
      if (held.button === 'copy') root.querySelector('button')!.textContent = done ? 'Copied' : 'Copy';
    };
    const root = UI.notice.build({ tone: held.tone, text: held.text, action: held.button ? { label: labels[held.button], onSelect: press } : null }).root;
    if (UI.errors) UI.errors.link(root, held.text);
    return root;
  }

  // {instruction, running, text, fresh, problem: {tone, text, button}, updated: {said, message}, sending}
  function improve(state: PrrAiImproveState, on: PrrAiImproveOn) {
    const titleId = id('prr-ai');
    const box = el('div', { class: 'prr-note prr-ai', role: 'group', 'aria-labelledby': titleId });
    const suggested = state.text != null && !state.updated;
    const title = suggested ? 'AI suggestion' : 'Improve this comment';
    box.append(head(title, titleId, suggested ? 'Your ' + (state.reply ? 'reply' : 'comment') + ' has not changed yet' : '', on));
    // the box's own button starts the same request, so the notice does not repeat it
    const retrying = !!state.problem && state.problem.button === 'retry';
    const shown = retrying ? Object.assign({}, state.problem, { button: null }) : state.problem;
    if (state.updated) {
      box.append(el('div', { class: 'prr-working prr-done' }, icon('check'), el('span', { role: 'status' }, state.updated.said)));
      box.append(el('p', { class: 'prr-muted prr-help' }, state.updated.message));
      if (state.problem) box.append(problem(state.problem, on));
      return box;
    }
    if (shown) box.append(problem(shown, on));
    const writing = suggested ? 'AI is rewriting it\u2026' : 'AI is writing a suggestion' + (state.progress ? ', ' + state.progress : '') + '. You can carry on.';
    // every button of the box goes in one row at its end, which the footer under the box takes over (content/ai.ts)
    const row = el('div', { class: 'prr-actions', 'data-slot': 'actions' });
    const instruct = (go: string) => {
      const form = line({ shown: true, label: 'How should AI rewrite it?', placeholder: 'For example: friendlier', value: state.instruction,
        at: 'instruction', go, typed: on.instruction, submit: on.start, blocked: state.running });
      const button = form.querySelector('button')!;
      button.type = 'button';
      button.addEventListener('click', () => form.requestSubmit());
      if (!suggested) button.classList.add('prr-primary');
      // while it writes, Stop takes its place
      if (state.running) button.remove(); else row.append(button);
      return form;
    };
    const stoppable = () => { const words = working(writing, on); row.append(words.querySelector('button')!); return words; };
    if (suggested) {
      const editor = UI.textbox.build({ labelledby: titleId, value: state.text });
      editor.field.rows = 3;
      editor.field.dataset.at = 'suggestion';
      editor.field.addEventListener('input', () => on.text(editor.field.value));
      box.append(editor.root);
      if (state.fresh != null) {
        const body = written(state.fresh);
        box.append(el('div', { class: 'prr-fresh' },
          el('div', { class: 'prr-note-head' }, el('strong', {}, 'A new suggestion'), press('Use this suggestion', 'fresh', on.useFresh)), body, showMore(body)));
      }
      if (state.running) box.append(stoppable());
      // with the comment submitted or removed there is nowhere to put it, and the notice says so
      const ended = !!state.problem && !!state.problem.ended;
      const undo = state.undo ? press('Undo', 'undo', on.undoFresh) : null;
      if (undo) row.prepend(undo);
      // beside the field for what should change, only its button shows (styles.ts)
      box.append(instruct('Rewrite'));
      if (!ended) row.append(press(state.reply ? 'Edit reply with this' : 'Edit comment with this', 'update', on.update, 'primary', { 'aria-disabled': state.sending ? 'true' : null }));
    } else if (state.running) box.append(stoppable());
    else box.append(instruct(retrying ? 'Try again' : 'Improve with AI'));
    if (row.children.length) box.append(row);
    return box;
  }

  function written(text: string) {
    const out = UI.markdown(text);
    out.classList.add('prr-answer');
    return out;
  }

  // a long answer stops at the textbox's height until asked for
  function showMore(body: HTMLElement) {
    body.id = id('prr-long');
    body.classList.add('prr-clip');
    const more = el('button', { type: 'button', class: 'prr-more', 'aria-controls': body.id, 'aria-expanded': 'false', hidden: true }, 'Show more');
    more.addEventListener('click', () => {
      const all = body.classList.toggle('prr-clip') === false;
      more.setAttribute('aria-expanded', String(all));
      more.textContent = all ? 'Show less' : 'Show more';
    });
    if (root.ResizeObserver) new ResizeObserver(() => { if (body.classList.contains('prr-clip') && body.clientHeight) more.hidden = body.scrollHeight <= body.clientHeight; }).observe(body);
    return more;
  }

  // {question, running, asked, problem, answers: [{question, answer}]}
  function ask(state: PrrAiAskState, on: PrrAiAskOn) {
    const titleId = id('prr-ai');
    const box = el('div', { class: 'prr-note prr-ai', role: 'group', 'aria-labelledby': titleId });
    box.append(head('Ask AI about this comment', titleId, 'Nothing here is posted to GitHub', on));
    (state.answers || []).forEach((one, at: number) => {
      const copy = copyButton('Copy answer ' + (at + 1), () => one.answer, on);
      copy.dataset.at = 'copy-' + at;
      // only the newest answer is open, so the question box stays near
      if (at === state.answers!.length - 1) box.append(el('div', { class: 'prr-qa' }, el('div', { class: 'prr-note-head' }, el('strong', {}, one.question), copy), written(one.answer)));
      else box.append(el('details', { class: 'prr-qa-old' }, el('summary', {}, one.question), el('div', { class: 'prr-qa' }, copy, written(one.answer))));
    });
    if (state.running) box.append(el('div', { class: 'prr-qa' }, state.asked ? el('strong', {}, state.asked) : null, working('AI is writing an answer. You can carry on.', on)));
    const retrying = !!state.problem && state.problem.button === 'retry';
    if (state.problem) box.append(problem(retrying ? Object.assign({}, state.problem, { button: null }) : state.problem, on));
    box.append(line({ shown: true, label: 'Your question', placeholder: (state.answers || []).length ? 'Ask a further question' : 'Ask about this comment or its code', value: state.question,
      at: 'question', go: retrying ? 'Try again' : 'Ask AI', typed: on.question, submit: on.ask, blocked: state.running }));
    return box;
  }

  // The field being typed in stays the same element from one drawing to the next, so the cursor does not move.
  // `fresh` is the drawing about to be shown; `changed` says that its text is new and replaces what is in the field.
  function keep(old: Element, fresh: Element, owner: unknown, changed: (was: PrrKeptField, field: PrrKeptField) => unknown) {
    const by = (field: HTMLElement) => field.dataset.at;
    const had = new Map<string | undefined, PrrKeptField>();
    old.querySelectorAll<PrrKeptField>('input, textarea').forEach((field) => had.set(by(field), field));
    fresh.querySelectorAll<PrrKeptField>('input, textarea').forEach((field) => {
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
      if (editor) field.closest('.prr-editor')!.replaceWith(editor);
      else field.replaceWith(was);
    });
  }

  UI.aiPanel = { improve, ask, keep };
})(self);
