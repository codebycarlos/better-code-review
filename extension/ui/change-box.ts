// "What should change?": what you want done to one of your own pending comments. It saves itself, on a pause and on leaving.
// build({ place, value, save(text) -> Promise<saved> }) -> { root, field, update(value), flush() }
interface PrrChangeBoxData { place?: string; value?: string | null; save(text: string, was: string): Promise<boolean | { conflict: string }> }
interface PrrChangeBox { root: HTMLElement; field: HTMLTextAreaElement; update(value: string): void; flush(): Promise<void> }
interface PrrUi { changeBox: { LIMIT: number; build(data: PrrChangeBoxData): PrrChangeBox } }

(function (root: typeof globalThis) {
  'use strict';
  const UI = (root.PRRUI = root.PRRUI || {});
  if (UI.changeBox) return;
  const { el, id } = UI.kit;
  const LIMIT = 2000, NEAR = 200, PAUSE = 800;
  const FAILED = 'Could not save. Copy your text before you leave this page.';

  const BOTH = 'This also changed in another tab. Both texts are kept.';
  // theirs was saved while you typed yours over `was`
  function both(mine: string, theirs: string, was: string) {
    if (mine === was || theirs.includes(mine)) return theirs;
    return mine.includes(theirs) ? mine : mine + '\n\n' + theirs;
  }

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
    let cut = false, saved = field.value, timer: ReturnType<typeof setTimeout> | undefined, running: Promise<void> = Promise.resolve();

    function counted() {
      const n = LIMIT - field.value.length;
      left.textContent = (cut ? 'Your paste was cut short. ' : '') + (n <= NEAR ? n + (n === 1 ? ' character left' : ' characters left') : '');
    }
    async function write() {
      const text = field.value;
      // back to what is saved: nothing is left to fail
      if (text === saved) { failed.replaceChildren(); return; }
      const was = saved;
      let ok: boolean | { conflict: string } = false;
      try { ok = await data.save(text, was); } catch (e) { ok = false; }
      if (typeof ok === 'object') {
        saved = ok.conflict;
        field.value = both(field.value, saved, was);
        counted();
        failed.replaceChildren();
        said.say(BOTH);
        await write();
      } else if (ok) {
        saved = text;
        failed.replaceChildren();
        said.say(left.textContent ? 'Saved. ' + left.textContent : 'Saved');
      } else if (failed.firstChild) {
        said.say(FAILED);
      } else {
        // the button goes once the text is saved, so focus leaves it for the field first
        const notice = UI.notice.build({ tone: 'danger', text: FAILED, action: { label: 'Try again', onSelect: () => { field.focus(); flush(); } } }).root;
        notice.setAttribute('role', 'alert');
        failed.replaceChildren(notice);
      }
    }
    function flush() {
      clearTimeout(timer);
      return (running = running.then(write));
    }
    // maxlength drops the end of a long paste without a word
    field.addEventListener('paste', (event) => {
      const pasted = event.clipboardData?.getData('text') || '';
      cut = pasted.length > LIMIT - field.value.length + field.selectionEnd - field.selectionStart;
      if (cut) setTimeout(() => { counted(); said.say(left.textContent!); }, 0);
    });
    field.addEventListener('input', (event) => { if ((event as InputEvent).inputType !== 'insertFromPaste') cut = false; counted(); clearTimeout(timer); timer = setTimeout(flush, PAUSE); });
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
