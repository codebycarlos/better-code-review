// Annotations on your pending comment: select words in its text, or press Enter on it, and say what should change. They are
// kept as the comment's one `request` string, written out as lines an agent can read, so nothing else that stores or sends it
// changes. Text in it that is not in that form, as an agent may send, is one note with no quote.
// parse(value) -> { list, earlier }, write(list, earlier) -> value.
// build({ place, value, save }) -> { root, bind(body), update(value), pencil, detach() }. pencil annotates all of the text. root holds
// what is announced and sits in our block; highlights are drawn in the comment's own text, with the editor and sentence picker right after it.
interface PrrAnnotation { quote: string; nth: number; says: string }
interface PrrAnnotateData { place?: string; value: string; save(text: string, was: string): Promise<boolean | { conflict: string }> }
interface PrrAnnotateHandle { root: HTMLElement; bind(body: HTMLElement | null): void; update(value: string): void; pencil: HTMLElement; detach(): void }
interface PrrAnnotate {
  parse(value?: string | null): { list: PrrAnnotation[]; earlier: PrrAnnotation[] };
  write(list: PrrAnnotation[], earlier?: PrrAnnotation[]): string;
  build(data: PrrAnnotateData): PrrAnnotateHandle;
}
interface PrrUi { annotate: PrrAnnotate }

(function (root: typeof globalThis) {
  'use strict';
  const UI = (root.PRRUI = root.PRRUI || {});
  if (UI.annotate) return;

  const EARLIER = 'Earlier feedback, keep following it.';
  const LINE = /^- ("(?:[^"\\]|\\.)*")(?: \((\d+)\))?: (.*)$/s;

  function parse(value?: string | null) {
    const list: PrrAnnotation[] = [], earlier: PrrAnnotation[] = [];
    const text = String(value || '').trim();
    if (!text) return { list, earlier };
    let into = list, last: PrrAnnotation | null = null, loose: string[] = [];
    const keepLoose = () => { const says = loose.join('\n').trim(); if (says) into.unshift({ quote: '', nth: 1, says }); loose = []; };
    for (const line of text.split('\n')) {
      const found = LINE.exec(line);
      if (found) {
        last = { quote: JSON.parse(found[1]!) as string, nth: Number(found[2] || 1), says: found[3]! };
        into.push(last);
      } else if (line === EARLIER) { keepLoose(); into = earlier; last = null; }
      else if (last && line.startsWith('  ')) last.says += '\n' + line.slice(2);
      else loose.push(line);
    }
    keepLoose();
    return { list, earlier };
  }

  function write(list: PrrAnnotation[], earlier: PrrAnnotation[] = []) {
    // a note with no quote goes first, as it was sent
    const section = (all: PrrAnnotation[]) => all.filter((a) => !a.quote).map((a) => a.says).concat(all.filter((a) => a.quote).map(line)).join('\n');
    const line = (a: PrrAnnotation) => '- ' + JSON.stringify(a.quote) + (a.nth > 1 ? ' (' + a.nth + ')' : '') + ': ' + a.says.replace(/[\n\u2028\u2029]/g, '\n  ');
    return [section(list), earlier.length ? EARLIER + '\n' + section(earlier) : ''].filter(Boolean).join('\n\n');
  }

  const { el, button, announcer, id } = UI.kit;

  // where the nth copy of the quote is in the text, or null once the text no longer holds it
  function rangeOf(text: string, a: PrrAnnotation): [number, number] | null {
    if (!a.quote) return null;
    let at = -1;
    for (let n = 0; n < a.nth; n++) { at = text.indexOf(a.quote, at + 1); if (at < 0) return null; }
    return [at, at + a.quote.length];
  }
  function quoted(text: string, start: number, end: number): PrrAnnotation | null {
    while (start < end && /\s/.test(text[start]!)) start++;
    while (end > start && /\s/.test(text[end - 1]!)) end--;
    if (start >= end) return null;
    const quote = text.slice(start, end);
    let nth = 1;
    for (let at = text.indexOf(quote); at >= 0 && at < start; at = text.indexOf(quote, at + 1)) nth++;
    return { quote, nth, says: '' };
  }
  function offset(body: Node, node: Node, at: number) {
    const before = body.ownerDocument!.createRange();
    before.selectNodeContents(body);
    before.setEnd(node, at);
    return before.toString().length;
  }
  function within(body: Node, picked: Range) {
    if (!picked.intersectsNode(body)) return null;
    const range = picked.cloneRange(), all = document.createRange();
    all.selectNodeContents(body);
    const before = range.compareBoundaryPoints(Range.START_TO_START, all) < 0, after = range.compareBoundaryPoints(Range.END_TO_END, all) > 0;
    const outside = document.createRange();
    if (before) { outside.setStart(range.startContainer, range.startOffset); outside.setEnd(all.startContainer, all.startOffset); if (outside.toString().trim()) return null; range.setStart(all.startContainer, all.startOffset); }
    if (after) { outside.setStart(all.endContainer, all.endOffset); outside.setEnd(range.endContainer, range.endOffset); if (outside.toString().trim()) return null; range.setEnd(all.endContainer, all.endOffset); }
    return range;
  }
  // our own keys stay ours, or GitHub's page shortcuts hear them
  const keep = (node: Node) => ['keydown', 'keyup', 'keypress'].forEach((type) => node.addEventListener(type, (e) => e.stopPropagation()));

  // one pill for the page, at the bottom right of a selection inside an annotatable text
  const bodies = new Map<HTMLElement, (start: number, end: number) => void>();
  let pill: { host: HTMLElement; run: () => void } | null = null;
  function hidePill() { if (pill) pill.host.remove(); pill = null; }
  function showPill() {
    const selection = document.getSelection();
    if (!selection || selection.isCollapsed || !selection.rangeCount) return hidePill();
    const picked = selection.getRangeAt(0);
    // a triple-click, or a drag past the last word, ends outside the text: keep what is inside, if nothing else was picked
    const found = [...bodies].map(([body, open]) => ({ body, open, range: within(body, picked) })).find((f) => f.range);
    if (!found) return hidePill();
    const { body, open } = found, range = found.range!;
    const start = offset(body, range.startContainer, range.startOffset), end = offset(body, range.endContainer, range.endOffset);
    const rects = range.getClientRects(), rect = rects[rects.length - 1];
    if (!rect || !body.textContent!.slice(start, end).trim()) return hidePill();
    hidePill();
    const run = () => { hidePill(); selection.removeAllRanges(); open(start, end); };
    const press = button('', { 'data-act': 'annotate', 'aria-label': 'Annotate selection', title: 'Annotate selection' }, 'small', 'primary');
    press.append(UI.kit.icon('marker'));
    press.addEventListener('mousedown', (e) => e.preventDefault());
    press.addEventListener('click', run);
    const { host } = UI.shadow('div', 'prr-ann-pill', press);
    // inline, so no rule of the page's or ours can leave it in the flow
    host.style.position = 'absolute';
    host.style.zIndex = '100';
    host.style.top = rect.bottom + window.scrollY + 4 + 'px';
    host.style.left = Math.max(4, rect.right + window.scrollX - 40) + 'px';
    document.body.append(host);
    pill = { host, run };
  }
  // what an annotation says, under its highlight on hover or keyboard focus; the pointer may move onto it, and Esc puts it away
  let tip: HTMLElement | null = null, showing = 0, hiding = 0;
  function hideTip(now = true) {
    clearTimeout(showing);
    clearTimeout(hiding);
    const away = () => { tip?.remove(); tip = null; UI.kit.tipOut(); };
    if (now) away(); else hiding = window.setTimeout(away, 150);
  }
  function showTip(mark: HTMLElement, says: string, wait: number) {
    hideTip();
    const at = UI.kit.tipIn(wait, mark) ? 0 : wait;
    showing = window.setTimeout(() => {
      if (!mark.isConnected) return;
      const { host } = UI.shadow('div', 'prr-ann-tip-host', el('div', { class: 'prr-ann-tip', 'aria-hidden': 'true' }, says));
      const rect = mark.getClientRects()[0] || mark.getBoundingClientRect();
      host.style.position = 'absolute';
      host.style.zIndex = '100';
      host.style.top = rect.bottom + window.scrollY + 4 + 'px';
      host.style.left = Math.max(4, Math.min(rect.left, document.documentElement.clientWidth - 328)) + window.scrollX + 'px';
      host.addEventListener('mouseenter', () => clearTimeout(hiding));
      host.addEventListener('mouseleave', () => hideTip(false));
      document.body.append(host);
      tip = host;
    }, at);
  }
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hideTip(); });

  let listening = false;
  function listen() {
    if (listening) return;
    listening = true;
    let waiting = 0;
    document.addEventListener('selectionchange', () => { clearTimeout(waiting); waiting = window.setTimeout(showPill, 150); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hidePill(); });
  }

  function build(data: PrrAnnotateData): PrrAnnotateHandle {
    let value = data.value, body: HTMLElement | null = null, painted = '', paintedText = '', listed = '';
    let open: { host: HTMLElement; about?: PrrAnnotation; focus?(): void } | null = null;
    // the annotation the editor is on, highlighted while you write it, and those it takes the place of
    let current: PrrAnnotation | null = null, hidden: PrrAnnotation[] = [];
    // text nodes split to draw highlights, joined again after, or one highlight breaks up at every old cut
    let cuts: [Text, Text][] = [];
    const said = announcer(), failed = el('p', { class: 'prr-ann-failed', role: 'alert' });
    // annotations with no highlight, their words no longer in the text, listed so they can still be changed or deleted
    const lost = el('div', { class: 'prr-ann-lost' });
    const box = el('div', { class: 'prr-ann' }, lost, failed, said.node);
    const at = data.place ? ', ' + data.place : '';
    // a shortcut for selecting all of the text; it sits beside GitHub's reaction buttons
    const pencil = button('', { 'data-act': 'annotate-comment', 'aria-label': 'Annotate whole comment' + at }, 'small');
    pencil.classList.add('prr-react');
  pencil.append(UI.kit.icon('marker'));
    pencil.addEventListener('click', () => annotate());
    const tipped = UI.kit.tip(pencil, 'Annotate', true);
    // GitHub's emoji tooltip beside it opens above, except on Files changed
    tipped.classList.toggle('prr-tip-above', !/\/pull\/\d+\/(files|changes)/.test(location.pathname));
    const pen = UI.shadow('div', 'prr-ann-pen', tipped);

    async function save(change: (list: PrrAnnotation[]) => PrrAnnotation[]) {
      let was = value;
      for (let tries = 0; tries < 2; tries++) {
        const { list, earlier } = parse(was);
        const next = write(change(list), earlier);
        const reply = await data.save(next, was);
        if (reply === true) { value = next; failed.textContent = ''; paint(); return true; }
        if (reply === false) break;
        was = reply.conflict;      // another tab saved first: the change is made again on what it saved
      }
      failed.textContent = 'Annotation not saved. Reload the page and try again.';
      return false;
    }

    const same = (a: PrrAnnotation, b: PrrAnnotation) => a.quote === b.quote && a.nth === b.nth && a.says === b.says;
    const marks = () => (body ? Array.from(body.querySelectorAll<HTMLElement>('mark[data-prr-ann]')) : []);
    function unpaint() {
      hideTip();
      marks().forEach((mark) => mark.replaceWith(...Array.from(mark.childNodes)));
      body?.querySelectorAll('[data-prr-ann-code]').forEach((code) => code.removeAttribute('data-prr-ann-code'));
      cuts.reverse().forEach(([head, tail]) => { if (head.nextSibling === tail) { head.appendData(tail.data); tail.remove(); } });
      cuts = [];
      painted = '';
    }
    const cut = (node: Text, at: number) => { const tail = node.splitText(at); cuts.push([node, tail]); return tail; };
    // one annotation is one highlight, however many text nodes it crosses: its pieces light up together
    function mark(start: number, end: number, a: PrrAnnotation, of: number) {
      const walk = document.createTreeWalker(body!, NodeFilter.SHOW_TEXT);
      const parts: [Text, number, number][] = [];
      for (let node = walk.nextNode() as Text | null, seen = 0; node && seen < end; node = walk.nextNode() as Text | null) {
        const from = Math.max(start - seen, 0), to = Math.min(end - seen, node.length);
        if (from < to && node.data.slice(from, to).trim()) parts.push([node, from, to]);
        seen += node.length;
      }
      parts.forEach(([node, from, to], n) => {
        const text = from ? cut(node, from) : node;
        if (to - from < text.length) cut(text, to - from);
        const m = el('mark', { class: a === current ? 'prr-mark prr-mark-on' : 'prr-mark', 'data-prr-ann': String(of) });
        const code = text.parentElement!.closest('code');
        if (code && code.textContent === text.data) code.setAttribute('data-prr-ann-code', '');
        text.replaceWith(m);
        m.append(text);
        const light = (on: boolean) => marks().filter((x) => x.dataset.prrAnn === String(of)).forEach((x) => x.classList.toggle('prr-mark-hot', on));
        // none while its editor is open, which already shows the words
        const peek = (wait: number) => { if (!open?.about || !same(open.about, a)) showTip(m, a.says, wait); };
        m.addEventListener('mouseenter', () => { light(true); peek(150); });
        m.addEventListener('mouseleave', () => { light(false); hideTip(false); });
        m.addEventListener('focus', () => { light(true); if (m.matches(':focus-visible')) peek(0); });
        m.addEventListener('blur', () => { light(false); hideTip(false); });
        const edit = (e: Event) => { e.preventDefault(); e.stopPropagation(); editor(a, [a]); };
        // a click on a link or a section's heading is GitHub's; Enter on the highlight still edits
        m.addEventListener('click', (e) => { if (!pill && !m.closest('a[href], summary')) edit(e); });
        m.dataset.prrSays = a.says;
        if (n) return;
        m.setAttribute('role', 'button');
        m.tabIndex = 0;
        m.setAttribute('aria-label', a.quote + ' Annotation: ' + a.says);
        m.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') edit(e); });
      });
    }
    function paint() {
      const { list } = parse(value);
      if (!body) return;
      unpaint();
      const text = body.textContent || '';
      const drawn = current ? list.filter((a) => !hidden.concat(current!).some((r) => same(a, r))).concat(current) : list.filter((a) => !hidden.some((r) => same(a, r)));
      drawn.forEach((a, n) => { const range = rangeOf(text, a); if (range) mark(range[0], range[1], a, n); });
      painted = value;
      paintedText = text;
      listLost(list.filter((a) => !rangeOf(text, a) && !hidden.some((r) => same(a, r))));
    }
    const about = (a: PrrAnnotation) => (a.quote ? '“' + a.quote + '”' : 'the whole comment');
    function listLost(all: PrrAnnotation[]) {
      // drawn again only when it changes, or a focused button is lost
      const next = all.length ? JSON.stringify(all) : '';
      if (next === listed) return;
      listed = next;
      const items = all.map((a) => {
        const edit = button('Edit', { 'aria-label': 'Edit annotation on ' + about(a) + at }, 'small');
        edit.addEventListener('click', () => editor(a, [a]));
        return el('li', {}, el('span', {}, (a.quote ? about(a) + ': ' : '') + a.says), edit);
      });
      lost.replaceChildren(...(items.length ? [el('p', { class: 'prr-ann-help' }, 'Annotations with no matching text'), el('ul', {}, ...items)] : []));
    }

    const after = (node: HTMLElement) => ((body!.tagName === 'TD' && body!.closest('table')) || body!).after(node);
    const home = () => { if (body) body.focus({ preventScroll: true }); };
    function shut() {
      if (!open) return;
      open.host.remove();
      open = null;
      if (body) body.removeAttribute('data-prr-picking');
      if (current || hidden.length) { current = null; hidden = []; paint(); }
    }

    // the editor for one annotation: `replaces` are those it takes the place of when saved
    function editor(a: PrrAnnotation, replaces: PrrAnnotation[]) {
      // one box at a time, and only Save, Enter or Delete writes what is in it
      if (open?.about) { open.focus!(); return; }
      shut();
      if (!body) return;
      let exists = replaces.length === 1 && replaces[0] === a;
      const heading = id('prr-ann'), help = id('prr-ann-help');
      const field = el('textarea', { rows: '3', 'aria-labelledby': heading, 'aria-describedby': help });
      field.value = a.says || replaces.map((r) => r.says).join('\n');
      const cancel = button('Cancel', null, 'small'), keepIt = button('Save', null, 'small', 'primary'), remove = button('Delete', null, 'small', 'danger');
      const dialog = el('div', { class: 'prr-ann-editor', role: 'dialog', 'aria-label': 'Annotation on ' + about(a) + at },
        el('label', { id: heading }, 'Annotate'), field,
        el('p', { class: 'prr-ann-help', id: help }, 'Enter saves. Esc cancels.'),
        el('div', { class: 'prr-ann-buttons' }, exists ? remove : null, el('span', { class: 'prr-ann-gap' }), cancel, keepIt));
      const { host } = UI.shadow('div', 'prr-ann-host', dialog);
      keep(host);
      let finished = false;
      const done = async (keepText: boolean, deleting = false) => {
        if (finished) return;
        finished = true;
        const says = field.value.replace(/[\u2028\u2029]/g, '\n').trim();
        // an emptied box writes nothing: deleting is the Delete button's job
        if (deleting || (keepText && says && !(exists && says === a.says))) {
          const made = { quote: a.quote, nth: a.nth, says };
          current = deleting ? null : made;
          hidden = replaces;
          const ok = await save((list) => list.filter((x) => !replaces.some((r) => same(x, r))).concat(deleting ? [] : [made]));
          if (!ok) { finished = false; current = a; return; }
          said.say(deleting ? 'Annotation deleted.' : 'Annotation saved.');
        }
        const kept = keepText && says ? says : a.says;
        shut();
        const first = marks().find((m) => m.getAttribute('aria-label') === a.quote + ' Annotation: ' + kept);
        if (first) first.focus(); else home();
      };
      cancel.addEventListener('click', () => done(false));
      keepIt.addEventListener('click', () => done(true));
      remove.addEventListener('click', () => done(true, true));
      dialog.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); done(false); } });
      field.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); done(true); }
      });
      current = a;
      hidden = replaces;
      after(host);
      open = { host, about: a, focus: () => field.focus() };
      paint();
      field.focus();
    }

    // a new annotation on start..end of the text, taking in any it touches; with no range, on all of it, in place of every other
    function annotate(range?: [number, number]) {
      // with a box already open, Annotate only goes back to it: nothing is saved
      if (open?.about) { open.focus!(); return; }
      shut();
      if (!body) return;
      const text = body.textContent || '', { list } = parse(value);
      let [start, end] = range || [0, text.length];
      const touched = range ? list.filter((a) => { const r = rangeOf(text, a); return r && r[0] < end && r[1] > start; }) : list;
      if (range) touched.forEach((a) => { const r = rangeOf(text, a)!; start = Math.min(start, r[0]); end = Math.max(end, r[1]); });
      const made = quoted(text, start, end);
      if (!made) return;
      const had = touched.length === 1 && touched[0]!.quote === made.quote && touched[0]!.nth === made.nth ? touched[0]! : null;
      return editor(had || made, touched);
    }

    function pick() {
      if (open?.about) { open.focus!(); return; }
      shut();
      if (!body) return;
      const text = body.textContent || '';
      const Segmenter = (Intl as unknown as { Segmenter: new (l: string, o: object) => { segment(t: string): Iterable<{ segment: string; index: number }> } }).Segmenter;
      const sentences: [number, number][] = [];
      // a line break ends a sentence, or a list reads as one
      let from = 0;
      for (const line of text.split('\n')) {
        for (const part of new Segmenter('en', { granularity: 'sentence' }).segment(line)) if (part.segment.trim()) sentences.push([from + part.index, from + part.index + part.segment.trimEnd().length]);
        from += line.length + 1;
      }
      if (!sentences.length) return;
      const options = sentences.map(([s, e]) => el('div', { role: 'option', class: 'prr-ann-option', tabindex: '-1', 'aria-selected': 'false' }, text.slice(s, e)));
      let here = 0, anchor = 0;
      const move = (to: number, extend: boolean) => {
        here = Math.max(0, Math.min(options.length - 1, to));
        if (!extend) anchor = here;
        options.forEach((o, n) => { o.tabIndex = n === here ? 0 : -1; o.setAttribute('aria-selected', String(n >= Math.min(anchor, here) && n <= Math.max(anchor, here))); });
        options[here]!.focus();
      };
      const choose = () => {
        const first = Math.min(anchor, here), last = Math.max(anchor, here);
        shut();
        annotate([sentences[first]![0], sentences[last]![1]]);
      };
      const cancel = button('Cancel', null, 'small');
      cancel.addEventListener('click', () => { shut(); home(); });
      const hint = id('prr-ann-hint');
      const dialog = el('div', { class: 'prr-ann-picker' },
        el('div', { role: 'listbox', 'aria-multiselectable': 'true', 'aria-label': 'Sentences to annotate' + at, 'aria-describedby': hint }, ...options),
        el('p', { class: 'prr-ann-help', id: hint }, 'Click a sentence, or use the arrow keys and Enter. Shift adds more.'), cancel);
      const { host } = UI.shadow('div', 'prr-ann-host', dialog);
      keep(host);
      options.forEach((o, n) => o.addEventListener('click', (e) => { move(n, e.shiftKey); if (!e.shiftKey) choose(); }));
      dialog.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') { e.preventDefault(); shut(); home(); return; }
        if ((e.target as Element).getAttribute('role') !== 'option') return;
        if (e.key === 'ArrowDown') move(here + 1, e.shiftKey);
        else if (e.key === 'ArrowUp') move(here - 1, e.shiftKey);
        else if (e.key === 'Home') move(0, e.shiftKey);
        else if (e.key === 'End') move(options.length - 1, e.shiftKey);
        else if (e.key.toLowerCase() === 'a' && (e.metaKey || e.ctrlKey)) { anchor = 0; move(options.length - 1, true); }
        else if (e.key === 'Enter' || e.key === ' ') choose();
        else return;
        e.preventDefault();
      });
      open = { host };
      after(host);
      body.setAttribute('data-prr-picking', '');
      move(0, false);
    }

    const onKey = (e: KeyboardEvent) => {
      if (e.target !== body) return;
      if (e.key === 'Enter') pick();
      else if (e.key.toLowerCase() === 'a' && (e.metaKey || e.ctrlKey)) annotate();
      else return;
      e.preventDefault();
      e.stopPropagation();
    };
    function unbind() {
      if (!body) return;
      unpaint();
      bodies.delete(body);
      body.removeEventListener('keydown', onKey);
      ['tabindex', 'role', 'aria-label', 'data-prr-annotatable'].forEach((name) => body!.removeAttribute(name));
      body = null;
      listLost([]);
    }
    function detach() {
      shut();
      hidePill();
      unbind();
    }
    function bind(next: HTMLElement | null) {
      if (next === body) {
        // GitHub drew the text again
        if (body && (painted !== value || paintedText !== body.textContent || (!marks().length && parse(value).list.some((a) => rangeOf(body!.textContent || '', a))))) paint();
        return;
      }
      // an open annotation editor moves to the new text with what is typed in it
      const kept = next && open?.about ? open : null;
      if (!kept) shut();
      hidePill();
      unbind();
      body = next;
      if (!body) return;
      listen();
      bodies.set(body, (start, end) => annotate([start, end]));
      body.addEventListener('keydown', onKey);
      body.tabIndex = 0;
      body.setAttribute('role', 'group');
      body.setAttribute('aria-label', 'Your comment' + at + '. Press Enter to choose what to annotate.');
      body.setAttribute('data-prr-annotatable', '');
      paint();
      if (!kept) return;
      after(kept.host);
      // the move drops the focus to the page
      if (!document.activeElement || document.activeElement === document.body) kept.focus!();
    }

    paint();
    return {
      root: box,
      bind,
      pencil: pen.host,
      update(next) { if (next !== value) { value = next; paint(); } },
      detach
    };
  }

  UI.annotate = { parse, write, build };
})(self);
