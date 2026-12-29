// "What should change?": what you want done to one of your own pending comments. It saves itself, on a pause and on leaving.
// build({ place, value, save(text) -> Promise<saved> }) -> { root, field, update(value), flush() }
interface PrrChangeBoxData { place?: string; value?: string | null; save(text: string): Promise<boolean> }
interface PrrChangeBox { root: HTMLElement; field: HTMLTextAreaElement; update(value: string): void; flush(): Promise<void> }
interface PrrUi { changeBox: { LIMIT: number; build(data: PrrChangeBoxData): PrrChangeBox } }

(function (root: typeof globalThis) {
  'use strict';
  const UI = (root.PRRUI = root.PRRUI || {});
  if (UI.changeBox) return;
  const { el, id } = UI.kit;
  const LIMIT = 2000, NEAR = 200, PAUSE = 800;
  const FAILED = 'Could not save. Copy your text before you leave this page.';

  function build(data: PrrChangeBoxData): PrrChangeBox {
    const title = id('prr-change'), count = id('prr-change-count');
    const editor = UI.textbox.build({ labelledby: title, describedby: count, value: data.value });
    const field = editor.field;
    field.maxLength = LIMIT;
    const left = el('div', { class: 'prr-change-left', id: count });
    const failed = el('div', { class: 'prr-change-failed' });
    const said = UI.kit.announcer();
    const box = el('section', { class: 'prr-change', 'aria-labelledby': title },
      el('div', { class: 'prr-change-head' }, el('strong', { id: title }, 'What should change?', data.place ? el('span', { class: 'prr-sr' }, ' ' + data.place) : null)),
      editor.root, left, failed, said.node);
    let saved = field.value, timer: ReturnType<typeof setTimeout> | undefined, running: Promise<void> = Promise.resolve();

    function counted() {
      const n = LIMIT - field.value.length;
      left.textContent = n <= NEAR ? n + (n === 1 ? ' character left' : ' characters left') : '';
    }
    async function write() {
      const text = field.value;
      if (text === saved) return;
      let ok = false;
      try { ok = await data.save(text); } catch (e) { ok = false; }
      if (ok) {
        saved = text;
        failed.replaceChildren();
        said.say('Saved');
      } else if (!failed.firstChild) {
        const notice = UI.notice.build({ tone: 'danger', text: FAILED, action: { label: 'Try again', onSelect: () => { flush(); } } }).root;
        notice.setAttribute('role', 'alert');
        failed.replaceChildren(notice);
      }
    }
    function flush() {
      clearTimeout(timer);
      return (running = running.then(write));
    }
    field.addEventListener('input', () => { counted(); clearTimeout(timer); timer = setTimeout(flush, PAUSE); });
    field.addEventListener('blur', () => { flush(); });
    counted();
    return { root: box, field, flush, update: (value: string) => {
      // words not saved yet are never written over
      if (field.value !== saved || value === saved) return;
      field.value = saved = value;
      counted();
    } };
  }

  UI.changeBox = { LIMIT, build };
})(self);
