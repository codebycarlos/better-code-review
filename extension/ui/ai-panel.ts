// The boxes under a comment for Improve with AI. Pure builders: each draws the state it is given and reports what was
// typed and pressed. An answer is put on the page as text nodes, never as HTML.
// improve(state, on) -> an element. The state is written beside the builder.
interface PrrAiProblem { tone?: string; text: string; button?: 'retry' | 'improve' | 'copy' | 'prefs' | null }
interface PrrAiImproveState {
  running?: boolean;
  progress?: string | null;
  text?: string | null;
  problem?: PrrAiProblem | null;
}
interface PrrAiImproveOn {
  close(): void;
  copy(): boolean | Promise<boolean>;
  cancel(): void;
  retry(): unknown;
  improve(): unknown;
  prefs(): unknown;
}
type PrrKeptField = (HTMLInputElement | HTMLTextAreaElement) & { prrOwner?: unknown; prrBuilt?: string };
interface PrrAiPanel {
  improve(state: PrrAiImproveState, on: PrrAiImproveOn): HTMLDivElement;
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

  function head(title: string, titleId: string, on: PrrAiImproveOn) {
    const close = UI.kit.button(icon('x'), { 'aria-label': 'Close', 'data-at': 'close' }, 'small', 'icon', 'quiet');
    close.addEventListener('click', () => on.close());
    return el('div', { class: 'prr-note-head' }, el('span', { class: 'prr-head-words' }, el('strong', { id: titleId }, title)),
      el('span', { class: 'prr-head-end' }, UI.kit.tip(close, 'Close')));
  }

  const working = (words: string, on: PrrAiImproveOn) => el('div', { class: 'prr-working' }, el('span', { class: 'prr-spinner', 'aria-hidden': 'true' }),
    el('span', {}, words), press('Stop', 'cancel', on.cancel));

  function problem(held: PrrAiProblem, on: PrrAiImproveOn) {
    const labels: Record<string, string> = { retry: 'Try again', improve: 'Improve with AI', copy: 'Copy', prefs: 'Open Preferences' };
    const press = async () => {
      const done = await on[held.button!]();
      if (held.button === 'copy') root.querySelector('button')!.textContent = done ? 'Copied' : 'Copy';
    };
    const root = UI.notice.build({ tone: held.tone, text: held.text, action: held.button ? { label: labels[held.button], onSelect: press } : null }).root;
    if (UI.errors) UI.errors.link(root, held.text);
    return root;
  }

  // {running, progress, text, problem: {tone, text, button}}
  function improve(state: PrrAiImproveState, on: PrrAiImproveOn) {
    const titleId = id('prr-ai');
    const box = el('div', { class: 'prr-note prr-ai', role: 'group', 'aria-labelledby': titleId });
    const suggested = state.text != null;
    box.append(head(suggested ? 'AI suggestion' : 'Improve this comment', titleId, on));
    // the box's own button starts the same request, so the notice does not repeat it
    const retrying = !!state.problem && state.problem.button === 'retry';
    const shown = retrying ? Object.assign({}, state.problem, { button: null }) : state.problem;
    if (shown) box.append(problem(shown, on));
    if (suggested) box.append(written(state.text!));
    // every button of the box goes in one row at its end, which the footer under the box takes over (content/ai.ts)
    const row = el('div', { class: 'prr-actions', 'data-slot': 'actions' });
    if (state.running) {
      const words = working('AI is writing a suggestion' + (state.progress ? ', ' + state.progress : '') + '. You can carry on.', on);
      row.append(words.querySelector('button')!);
      box.append(words);
    } else if (!suggested || retrying) row.append(press(retrying ? 'Try again' : 'Improve with AI', 'instruction-go', on.improve, 'primary'));
    if (row.children.length) box.append(row);
    return box;
  }

  function written(text: string) {
    const out = UI.markdown(text);
    out.classList.add('prr-answer');
    return out;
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

  UI.aiPanel = { improve, keep };
})(self);
