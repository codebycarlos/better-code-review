// "What should change?": what you want done to one of your own pending comments. It saves itself, on a pause and on leaving.
// While it is empty and unused it is one line, the size of GitHub's unopened reply box.
// build({ place, value, save(text) -> Promise<saved> }) -> { root, field, update(value), flush() }
interface PrrChangeBoxData { place?: string; value?: string | null; save(text: string, was: string): Promise<boolean | { conflict: string }> }
interface PrrChangeBox { root: HTMLElement; field: HTMLTextAreaElement; update(value: string): void; flush(): Promise<void> }
interface PrrUi { changeBox: { build(data: PrrChangeBoxData): PrrChangeBox } }

(function (root: typeof globalThis) {
  'use strict';
  const UI = (root.PRRUI = root.PRRUI || {});
  if (UI.changeBox) return;
  const { el, id } = UI.kit;
  const PAUSE = 800;
  const FAILED = 'Could not save. Copy your text before you leave this page.';

  const BOTH = 'This also changed in another tab. Both texts are kept.';
  // theirs was saved while you typed yours over `was`
  function both(mine: string, theirs: string, was: string) {
    if (mine === was || theirs.includes(mine)) return theirs;
    return mine.includes(theirs) ? mine : mine + '\n\n' + theirs;
  }

  function build(data: PrrChangeBoxData): PrrChangeBox {
    const title = id('prr-change');
    const editor = UI.textbox.build({ labelledby: title, value: data.value, placeholder: 'Write a note' });
    const field = editor.field;
    const failed = el('div', { class: 'prr-change-failed' });
    const said = UI.kit.announcer();
    const box = el('section', { class: 'prr-change', 'aria-labelledby': title },
      el('div', { class: 'prr-change-head' }, el('strong', { id: title }, 'What should change?', data.place ? el('span', { class: 'prr-sr' }, ' ' + data.place) : null),
        el('span', { class: 'prr-muted' }, 'Private note, not posted')),
      editor.root, failed, said.node);
    let saved = field.value, timer: ReturnType<typeof setTimeout> | undefined, running: Promise<void> = Promise.resolve();

    // One line while there is nothing in it, nothing to say about it and nobody in it. The text field itself is the line, so a
    // click, Tab or a screen reader reaches it as usual.
    let pressed = false;
    const within = () => { const active = (box.getRootNode() as Document | ShadowRoot).activeElement; return !!active && box.contains(active); };
    function size() {
      if (pressed) return;
      const shut = !field.value && !failed.firstChild && !within();
      if (shut && field.hidden) editor.root.querySelector<HTMLElement>('[role="tab"]')!.click();
      box.toggleAttribute('data-shut', shut);
      if (!within()) watch(false);
    }
    // A press elsewhere must land before the page below moves up
    const down = () => { pressed = true; };
    const landed = () => { pressed = false; size(); };
    const up = () => setTimeout(landed);
    function watch(on: boolean) {
      const each = on ? 'addEventListener' : 'removeEventListener';
      root[each]('pointerdown', down, true);
      root[each]('click', landed, true);
      root[each]('pointerup', up, true);
      root[each]('pointercancel', up, true);
    }
    box.addEventListener('focusin', () => { box.removeAttribute('data-shut'); watch(true); });
    // a redraw moves the box, and focus is back in it before the timer
    box.addEventListener('focusout', () => setTimeout(size));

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
        failed.replaceChildren();
        said.say(BOTH);
        await write();
      } else if (ok) {
        saved = text;
        failed.replaceChildren();
        said.say('Saved');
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
      return (running = running.then(write).then(size));
    }
    field.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(flush, PAUSE); });
    field.addEventListener('blur', () => { flush(); });
    size();
    return { root: box, field, flush, update: (value: string) => {
      // words not saved yet are never written over
      if (field.value !== saved || value === saved) return;
      field.value = saved = value;
      size();
    } };
  }

  UI.changeBox = { build };
})(self);
