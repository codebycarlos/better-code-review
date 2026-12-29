// Annotations on your pending comment: select words in its text, or press Enter on it, and say what should change. They are
// kept as the comment's one `request` string, written out as lines an agent can read, so nothing else that stores or sends it
// changes. Text saved before annotations is one annotation on the whole comment.
// parse(value) -> { list, earlier }, write(list, earlier) -> value, retire(value) -> value with every annotation moved to earlier.
// build({ place, value, save }) -> { root, bind(body), update(value), detach() }. root holds the whole-comment annotations and
// sits in our block; highlights are drawn in the comment's own text, with the editor and sentence picker right after it.
interface PrrAnnotation { quote: string | null; nth: number; says: string }
interface PrrAnnotateData { place?: string; value: string; save(text: string, was: string): Promise<boolean | { conflict: string }> }
interface PrrAnnotateHandle { root: HTMLElement; bind(body: HTMLElement | null): void; update(value: string): void; pencil: HTMLElement; detach(): void }
interface PrrAnnotate {
  parse(value?: string | null): { list: PrrAnnotation[]; earlier: PrrAnnotation[] };
  write(list: PrrAnnotation[], earlier?: PrrAnnotation[]): string;
  retire(value: string): string;
  build(data: PrrAnnotateData): PrrAnnotateHandle;
}
interface PrrUi { annotate: PrrAnnotate }

(function (root: typeof globalThis) {
  'use strict';
  const UI = (root.PRRUI = root.PRRUI || {});
  if (UI.annotate) return;

  const EARLIER = 'Earlier feedback, keep following it.';
  const LINE = /^- (?:(Whole comment)|("(?:[^"\\]|\\.)*")(?: \((\d+)\))?): (.*)$/;

  function parse(value?: string | null) {
    const list: PrrAnnotation[] = [], earlier: PrrAnnotation[] = [];
    const text = String(value || '').trim();
    if (!text) return { list, earlier };
    let into = list, last: PrrAnnotation | null = null;
    for (const line of text.split('\n')) {
      const found = LINE.exec(line);
      if (found) {
        last = { quote: found[1] ? null : JSON.parse(found[2]!) as string, nth: Number(found[3] || 1), says: found[4]! };
        into.push(last);
      } else if (line === EARLIER) { into = earlier; last = null; }
      else if (last && line.startsWith('  ')) last.says += '\n' + line.slice(2);
      else if (line.trim()) return { list: [{ quote: null, nth: 1, says: text }], earlier: [] };
    }
    return { list, earlier };
  }

  function write(list: PrrAnnotation[], earlier: PrrAnnotation[] = []) {
    const line = (a: PrrAnnotation) => '- ' + (a.quote === null ? 'Whole comment' : JSON.stringify(a.quote) + (a.nth > 1 ? ' (' + a.nth + ')' : '')) + ': ' + a.says.replace(/\n/g, '\n  ');
    return [list.map(line).join('\n'), earlier.length ? EARLIER + '\n' + earlier.map(line).join('\n') : ''].filter(Boolean).join('\n\n');
  }

  function retire(value: string) {
    const { list, earlier } = parse(value);
    return write([], earlier.concat(list));
  }

  const { el, button, announcer, id } = UI.kit;

  // where the nth copy of the quote is in the text, or null once the text no longer holds it
  function rangeOf(text: string, a: PrrAnnotation): [number, number] | null {
    if (a.quote === null || !a.quote) return null;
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
    press.append(UI.kit.icon('pencil'));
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
    const away = () => { tip?.remove(); tip = null; };
    if (now) away(); else hiding = window.setTimeout(away, 150);
  }
  function showTip(mark: HTMLElement, says: string, wait: number) {
    hideTip();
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
    }, wait);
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
    let value = data.value, body: HTMLElement | null = null, painted = '';
    let open: { host: HTMLElement; about?: PrrAnnotation; focus?(): void; done(keepText: boolean, stay?: boolean): Promise<boolean> | void } | null = null;
    // the annotation the editor is on, highlighted while you write it, and those it takes the place of
    let current: PrrAnnotation | null = null, hidden: PrrAnnotation[] = [];
    // text nodes split to draw highlights, joined again after, or one highlight breaks up at every old cut
    let cuts: [Text, Text][] = [], pressing = false, turns = 0;
    // a press on a highlight must not close the editor first, or switching annotations closes and reopens it
    const holdOpen = (node: Node) => node.addEventListener('mousedown', () => {
      pressing = true;
      document.addEventListener('mouseup', () => setTimeout(() => { pressing = false; }), { once: true, capture: true });
    });
    const said = announcer(), whole = el('div', { class: 'prr-ann-whole' }), failed = el('p', { class: 'prr-ann-failed', role: 'alert' });
    const box = el('div', { class: 'prr-ann' }, whole, failed, said.node);
    const at = data.place ? ', ' + data.place : '';
    // one press annotates the whole comment; it sits beside GitHub's reaction buttons
    const pencil = button('', { 'data-act': 'annotate-comment', 'aria-label': 'Annotate whole comment' + at }, 'small');
    pencil.append(UI.kit.icon('pencil'));
    pencil.addEventListener('click', () => { annotate(null); });
    const pen = UI.shadow('div', 'prr-ann-pen', UI.kit.tip(pencil, 'Annotate whole comment'));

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
        holdOpen(m);
        const edit = (e: Event) => { e.preventDefault(); e.stopPropagation(); editor(a, [a]); };
        m.addEventListener('click', (e) => { if (!pill) edit(e); });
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
      whole.replaceChildren(...list.filter((a) => a.quote === null).map((a) => {
        const press = el('button', { type: 'button', class: 'prr-ann-all', 'data-act': 'annotation' }, el('strong', {}, 'Whole comment:'), ' ' + a.says);
        press.addEventListener('click', () => editor(a, [a]));
        holdOpen(press);
        return press;
      }));
      if (!body) return;
      unpaint();
      body.toggleAttribute('data-prr-whole', !!open?.about && open.about.quote === null);
      const text = body.textContent || '';
      const drawn = current ? list.filter((a) => !hidden.concat(current!).some((r) => same(a, r))).concat(current) : list.filter((a) => !hidden.some((r) => same(a, r)));
      drawn.forEach((a, n) => { const range = rangeOf(text, a); if (range) mark(range[0], range[1], a, n); });
      painted = value;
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
    async function editor(a: PrrAnnotation, replaces: PrrAnnotation[]) {
      if (open?.about && same(open.about, a)) { open.focus!(); return; }
      const before = open, turn = ++turns;
      // an editor already open is saved and stays up until the new one takes its place
      if (before && (await before.done(true, true)) === false) return;
      if (!body || turn !== turns) return;
      const exists = replaces.length === 1 && replaces[0] === a;
      const heading = id('prr-ann'), help = id('prr-ann-help');
      const field = el('textarea', { rows: '3', 'aria-labelledby': heading, 'aria-describedby': help });
      field.value = a.says || replaces.map((r) => r.says).join('\n');
      const cancel = button('Cancel', null, 'small'), keepIt = button('Save', null, 'small', 'primary'), remove = button('Delete', null, 'small', 'danger');
      const dialog = el('div', { class: 'prr-ann-editor', role: 'dialog', 'aria-label': (a.quote === null ? 'Annotation on the whole comment' : 'Annotation on “' + a.quote + '”') + at },
        el('label', { id: heading }, a.quote === null ? 'What should change overall?' : 'What should change?'), field,
        el('p', { class: 'prr-ann-help', id: help }, 'Enter saves. Esc cancels.'),
        el('div', { class: 'prr-ann-buttons' }, exists ? remove : null, el('span', { class: 'prr-ann-gap' }), cancel, keepIt));
      const { host } = UI.shadow('div', 'prr-ann-host', dialog);
      keep(host);
      let finished = false;
      const done = async (keepText: boolean, focus = false, deleting = false, stay = false) => {
        if (finished) return true;
        finished = true;
        const says = field.value.trim();
        const drop = deleting || (keepText && !says && exists);
        if (drop || (keepText && says && !(exists && says === a.says))) {
          const made = { quote: a.quote, nth: a.nth, says };
          current = drop || made.quote === null ? null : made;
          hidden = replaces;
          const ok = await save((list) => list.filter((x) => !replaces.some((r) => same(x, r))).concat(drop ? [] : [made]));
          if (!ok) { finished = false; current = a.quote === null ? null : a; return false; }
          said.say(drop ? 'Annotation deleted.' : 'Annotation saved.');
        }
        if (stay) return true;
        shut();
        if (focus) { const first = marks().find((m) => m.getAttribute('aria-label') === a.quote + ' Annotation: ' + says); if (first) first.focus(); else home(); }
        return true;
      };
      cancel.addEventListener('click', () => done(false, true));
      keepIt.addEventListener('click', () => done(true, true));
      remove.addEventListener('click', () => done(true, true, true));
      field.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') { e.preventDefault(); done(false, true); }
        else if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); done(true, true); }
      });
      // a press elsewhere keeps what was typed
      dialog.addEventListener('focusout', () => setTimeout(() => { if (!pressing && host.isConnected && document.activeElement !== host && document.hasFocus()) done(true); }));
      current = a.quote === null ? null : a;
      hidden = replaces;
      if (before?.host.isConnected) before.host.replaceWith(host); else after(host);
      open = { host, about: a, focus: () => field.focus(), done: (keepText, stay) => done(keepText, false, false, stay) };
      paint();
      field.focus();
    }

    // a new annotation on start..end of the text, taking in any it touches, or on the whole comment
    function annotate(start: number | null, end = 0) {
      if (!body) return;
      const text = body.textContent || '', { list } = parse(value);
      if (start === null) {
        const had = list.find((a) => a.quote === null);
        return editor(had || { quote: null, nth: 1, says: '' }, had ? [had] : []);
      }
      const touched = list.filter((a) => { const r = rangeOf(text, a); return r && r[0] < end && r[1] > start!; });
      touched.forEach((a) => { const r = rangeOf(text, a)!; start = Math.min(start!, r[0]); end = Math.max(end, r[1]); });
      const made = quoted(text, start, end);
      if (!made) return;
      const had = touched.length === 1 && touched[0]!.quote === made.quote && touched[0]!.nth === made.nth ? touched[0]! : null;
      return editor(had || made, touched);
    }

    async function pick() {
      if (open) await open.done(true);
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
      if (!sentences.length) return annotate(null);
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
        if (first === 0 && last === options.length - 1 && options.length > 1) annotate(null);
        else annotate(sentences[first]![0], sentences[last]![1]);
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
      open = { host, done: () => shut() };
      after(host);
      body.setAttribute('data-prr-picking', '');
      move(0, false);
    }

    const onKey = (e: KeyboardEvent) => {
      if (e.target !== body) return;
      if (e.key === 'Enter') pick();
      else if (e.key.toLowerCase() === 'a' && (e.metaKey || e.ctrlKey)) annotate(null);
      else return;
      e.preventDefault();
      e.stopPropagation();
    };
    function detach() {
      shut();
      hidePill();
      if (!body) return;
      unpaint();
      bodies.delete(body);
      body.removeEventListener('keydown', onKey);
      ['tabindex', 'role', 'aria-label', 'data-prr-annotatable', 'data-prr-whole'].forEach((name) => body!.removeAttribute(name));
      body = null;
    }
    function bind(next: HTMLElement | null) {
      if (next === body) {
        // GitHub drew the text again
        if (body && (painted !== value || (!marks().length && parse(value).list.some((a) => rangeOf(body!.textContent || '', a))))) paint();
        return;
      }
      detach();
      body = next;
      if (!body) return;
      listen();
      bodies.set(body, (start, end) => annotate(start, end));
      body.addEventListener('keydown', onKey);
      body.tabIndex = 0;
      body.setAttribute('role', 'group');
      body.setAttribute('aria-label', 'Your comment' + at + '. Press Enter to choose what to annotate.');
      body.setAttribute('data-prr-annotatable', '');
      paint();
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

  UI.annotate = { parse, write, retire, build };
})(self);
