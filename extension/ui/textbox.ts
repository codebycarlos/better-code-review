// A text box like GitHub's own, with its Write and Preview tabs and no formatting bar.
// build({ labelledby, describedby, placeholder, value }) -> { root, field }
interface PrrTextboxData { labelledby?: string; describedby?: string; placeholder?: string; value?: string | null }
interface PrrUi { textbox: { build(data: PrrTextboxData): { root: HTMLDivElement; field: HTMLTextAreaElement } } }

(function (root: typeof globalThis) {
  'use strict';
  const UI = (root.PRRUI = root.PRRUI || {});
  if (UI.textbox) return;
  const { el, id } = UI.kit;

  function build(data: PrrTextboxData) {
    const field = el('textarea', { class: 'prr-textarea', 'aria-labelledby': data.labelledby, 'aria-describedby': data.describedby, placeholder: data.placeholder });
    field.value = data.value || '';
    const preview = el('div', { class: 'prr-preview', hidden: true });
    const tab = (name: string, selected: boolean) => el('button', { type: 'button', role: 'tab', class: 'prr-tab', 'aria-selected': String(selected), tabindex: selected ? '0' : '-1' }, name);
    const tabs = [tab('Write', true), tab('Preview', false)];
    const body = el('div', { class: 'prr-editor-body', id: id('prr-panel'), role: 'tabpanel' }, field, preview);
    tabs.forEach((button) => { button.id = id('prr-tab'); button.setAttribute('aria-controls', body.id); });
    body.setAttribute('aria-labelledby', tabs[0]!.id);
    function choose(at: number) {
      body.setAttribute('aria-labelledby', tabs[at]!.id);
      tabs.forEach((button, i) => { button.setAttribute('aria-selected', String(i === at)); button.tabIndex = i === at ? 0 : -1; });
      // the preview holds nothing to tab to, so the panel takes the focus
      if (at === 1) body.tabIndex = 0; else body.removeAttribute('tabindex');
      field.hidden = at === 1;
      preview.hidden = at === 0;
      draw();
    }
    function draw() {
      if (field.value.trim()) preview.replaceChildren(UI.markdown(field.value));
      else preview.textContent = 'Nothing to preview';
    }
    // code that changes the text (a new AI suggestion) redraws an open preview
    const own = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value');
    Object.defineProperty(field, 'value', { configurable: true, get: () => own!.get!.call(field),
      set: (text: string) => { own!.set!.call(field, text); if (!preview.hidden) draw(); } });
    tabs.forEach((button, i) => {
      button.addEventListener('click', () => choose(i));
      button.addEventListener('keydown', (event) => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        event.preventDefault();
        choose(1 - i);
        tabs[1 - i]!.focus();
      });
    });
    return { root: el('div', { class: 'prr-editor' }, el('div', { class: 'prr-tabs', role: 'tablist' }, ...tabs), body), field };
  }

  UI.textbox = { build };
})(self);
