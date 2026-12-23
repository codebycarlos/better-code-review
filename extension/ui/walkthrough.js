// The walkthrough under the pull request description
(function (root) {
  'use strict';
  const UI = (root.PRRUI = root.PRRUI || {});
  const LIGHT = '--w-fg:var(--fgColor-default,#1f2328);--w-muted:var(--fgColor-muted,#59636e);--w-bg:var(--bgColor-default,#fff);--w-head:var(--bgColor-muted,#f6f8fa);--w-line:var(--borderColor-default,#d1d9e0);--w-link:var(--fgColor-accent,#0969da);--w-attn:var(--fgColor-attention,#9a6700);--w-ok:var(--fgColor-success,#1a7f37);--w-focus:var(--focus-outlineColor,#0969da);--w-btn:var(--button-default-bgColor-rest,#f6f8fa);--w-add:var(--diffBlob-additionLine-bgColor,#dafbe1);--w-del:var(--diffBlob-deletionLine-bgColor,#ffebe9);--w-kw:var(--color-prettylights-syntax-keyword,#cf222e);--w-str:var(--color-prettylights-syntax-string,#0a3069);--w-con:var(--color-prettylights-syntax-constant,#0550ae);--w-com:var(--color-prettylights-syntax-comment,#59636e);--w-fn:var(--color-prettylights-syntax-entity,#6639ba);';
  const DARK = '--w-fg:var(--fgColor-default,#f0f6fc);--w-muted:var(--fgColor-muted,#9198a1);--w-bg:var(--bgColor-default,#0d1117);--w-head:var(--bgColor-muted,#151b23);--w-line:var(--borderColor-default,#3d444d);--w-link:var(--fgColor-accent,#4493f8);--w-attn:var(--fgColor-attention,#d29922);--w-ok:var(--fgColor-success,#3fb950);--w-focus:var(--focus-outlineColor,#4493f8);--w-btn:var(--button-default-bgColor-rest,#212830);--w-add:var(--diffBlob-additionLine-bgColor,#12261e);--w-del:var(--diffBlob-deletionLine-bgColor,#25171c);--w-kw:var(--color-prettylights-syntax-keyword,#ff7b72);--w-str:var(--color-prettylights-syntax-string,#a5d6ff);--w-con:var(--color-prettylights-syntax-constant,#79c0ff);--w-com:var(--color-prettylights-syntax-comment,#9198a1);--w-fn:var(--color-prettylights-syntax-entity,#d2a8ff);';
  const WRITING = 'AI is writing the walkthrough…';
  const STYLES = [
    ':host{display:block;margin:16px 0}',
    '.w{' + LIGHT + 'font:14px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans",Helvetica,Arial,sans-serif;color:var(--w-fg);text-align:left;overflow-wrap:anywhere}',
    '@media (prefers-color-scheme:dark){.w{' + DARK + '}}',
    ':host-context([data-color-mode=dark]) .w,:is([data-color-mode=dark],[data-theme=dark]) .w{' + DARK + '}',
    ':host-context([data-color-mode=light]) .w,:is([data-color-mode=light],[data-theme=light]) .w{' + LIGHT + '}',
    '.card{border:1px solid var(--w-line);border-radius:6px;background:var(--w-bg);margin:0 0 12px;overflow:hidden}',
    'h2,h3,h4,p,ul{margin:0;padding:0;font-size:14px}ul{list-style:none}',
    '.head,.sub,.foot{display:flex;flex-wrap:wrap;gap:4px 12px;align-items:center;justify-content:space-between;padding:8px 16px}',
    '.head,.sub{background:var(--w-head);font-weight:600}.sub{border-top:1px solid var(--w-line);border-bottom:1px solid var(--w-line)}',
    '.body{padding:12px 16px;display:flex;flex-direction:column;gap:10px}',
    '.muted{color:var(--w-muted);font-weight:400}.strong{font-weight:600}',
    'a{color:var(--w-link);text-decoration:none}a:hover{text-decoration:underline}',
    'button{font-family:inherit;font-size:12px;font-weight:500;line-height:20px;color:var(--w-fg);background:var(--w-btn);border:1px solid var(--w-line);border-radius:6px;padding:3px 12px;cursor:pointer}',
    ':is(button,a,summary,.picture,.code):focus-visible{outline:2px solid var(--w-focus);outline-offset:-2px}',
    '.row{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center}',
    '.scope{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:4px 12px;padding:8px 0;border-top:1px solid var(--w-line)}.scope code{justify-self:start}.scope span{grid-column:1/-1}',
    'summary{display:flex;gap:10px;align-items:center;padding:10px 16px;cursor:pointer;list-style:none;background:var(--w-head)}summary::-webkit-details-marker{display:none}',
    'summary::before{content:"";flex:none;width:6px;height:6px;border:solid var(--w-muted);border-width:0 2px 2px 0;transform:rotate(-45deg)}details[open]>summary::before{transform:rotate(45deg)}',
    'details[open]>summary{border-bottom:1px solid var(--w-line)}',
    '.two{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px}',
    '.file{border:1px solid var(--w-line);border-radius:6px;overflow:hidden}.file .foot{background:var(--w-head);border-bottom:1px solid var(--w-line)}',
    '.code{overflow-x:auto;font:12px/20px ui-monospace,SFMono-Regular,Menlo,monospace}.code table{border-collapse:collapse;min-width:100%}',
    '.code td{white-space:pre;padding:0 8px;overflow-wrap:normal}.code td.n{color:var(--w-muted);text-align:right;width:1%}tr.add{background:var(--w-add)}tr.del{background:var(--w-del)}',
    '.kw{color:var(--w-kw)}.str{color:var(--w-str)}.con{color:var(--w-con)}.com{color:var(--w-com)}.fn{color:var(--w-fn)}',
    'code{font:12px ui-monospace,SFMono-Regular,Menlo,monospace;background:var(--w-head);border-radius:6px;padding:2px 6px}',
    '.point{display:grid;grid-template-columns:90px 1fr;gap:8px;padding:6px 0;border-top:1px solid var(--w-line)}',
    '.status{font-weight:600}.status::before{display:inline-block;width:16px}.status.met::before{content:"\\2713";color:var(--w-ok)}.status.partly::before,.status.missing::before{content:"\\25B2";font-size:11px;color:var(--w-attn)}.status.unsure::before{content:"?";color:var(--w-muted)}',
    'ul.body a{text-decoration:underline}.count{flex:none}.picture{overflow-x:auto}.pic{display:block;margin:0 auto;max-width:100%;height:auto;font:12px/1 -apple-system,"Segoe UI",sans-serif}',
    '.pic .node{fill:var(--w-head);stroke:var(--w-line)}.pic .node.new{stroke:var(--w-ok)}.pic .name{fill:var(--w-fg)}.pic .flag{fill:var(--w-ok);font-weight:600}',
    '.pic .arrow{fill:none;stroke:var(--w-muted)}.pic .tip{fill:var(--w-muted)}.pic .on{fill:var(--w-muted);stroke:var(--w-bg);stroke-width:4px;paint-order:stroke}',
    '.hidden{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}'
  ].join('\n');

  const given = (c) => ![null, undefined, ''].includes(c);
  function el(tag, attrs, ...children) {
    const node = document.createElement(tag);
    Object.entries(Object.assign({}, attrs)).forEach(([k, v]) => node.setAttribute(k, v));
    node.append(...children.filter(given));
    return node;
  }
  const button = (name, run) => { const b = el('button', { type: 'button' }, name); b.addEventListener('click', run); return b; };
  const link = (name, href, label) => el('a', Object.assign({ href }, label ? { 'aria-label': label } : {}), name);

  // GitHub names each file in Files changed by the SHA-256 of its path
  function fileLink(state, path) {
    const a = link('View in Files changed', state.repoUrl + '/pull/' + state.pr + '/files', 'View ' + path + ' in Files changed');
    const subtle = root.crypto ? root.crypto.subtle : null;
    if (!subtle) return a;
    subtle.digest('SHA-256', new TextEncoder().encode(path)).then((sum) => {
      a.setAttribute('href', a.getAttribute('href') + '#diff-' + Array.from(new Uint8Array(sum)).map((b) => b.toString(16).padStart(2, '0')).join(''));
    });
    return a;
  }

  const KEYWORDS = 'const let var function return if else for while of in new class def import from export await async try catch except raise throw end do type interface extends yield'.split(' ');
  // One group for each kind of token, in the order of KINDS
  const TOKEN = new RegExp([
    /(\/\/.*$|#\s.*$|\/\*.*?\*\/)/.source,
    /("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)/.source,
    '\\b(' + KEYWORDS.join('|') + ')\\b',
    /\b(true|false|null|undefined|None|True|False|nil|\d+(?:\.\d+)?)\b/.source,
    /\b([A-Za-z_]\w*)(?=\()/.source
  ].join('|'), 'g');
  const KINDS = ['com', 'str', 'kw', 'con', 'fn'];

  function colours(text) {
    const out = [];
    let at = 0;
    for (const hit of text.matchAll(TOKEN)) {
      const kind = KINDS[hit.slice(1).findIndex((g) => g !== undefined)];
      out.push(text.slice(at, hit.index), el('span', { class: kind }, hit[0]));
      at = hit.index + hit[0].length;
    }
    out.push(text.slice(at));
    return out;
  }

  const ROW = new Map([['+', ['add', 'added']], ['-', ['del', 'removed']], [' ', ['', '']]]);

  function fileCard(state, file, head) {
    const address = state.repoUrl + '/blob/' + head + '/' + file.path.split('/').map(encodeURIComponent).join('/');
    const whole = file.status === 'deleted' ? null : link('Whole file', address, 'Whole file ' + file.path);
    const rows = file.lines.map(([mark, number, text]) => {
      const [cls, said] = ROW.has(mark) ? ROW.get(mark) : ROW.get(' ');
      return el('tr', cls ? { class: cls } : {}, el('td', { class: 'n' }, String(number)),
        el('td', {}, el('span', { 'aria-hidden': 'true' }, mark + ' '), said ? el('span', { class: 'hidden' }, said + ': ') : null, ...colours(text)));
    });
    const code = rows.length ? el('div', { class: 'code', tabindex: '0', role: 'group', 'aria-label': 'Lines of ' + file.path }, el('table', {}, el('tbody', {}, ...rows))) : null;
    return el('div', { class: 'file' },
      el('div', { class: 'foot' }, el('span', {}, el('code', {}, file.path)), el('span', { class: 'row' }, fileLink(state, file.path), whole)),
      code, file.more ? el('p', { class: 'foot muted' }, file.more + ' more lines in Files changed') : null);
  }

  function commitList(state, commits, id) {
    if (!commits.length) return null;
    const items = commits.map((c) => el('li', {}, link(c.sha.slice(0, 7), state.repoUrl + '/pull/' + state.pr + '/commits/' + c.sha), ' ' + c.title));
    return el('details', { class: 'card', 'data-id': id },
      el('summary', {}, commits.length === 1 ? '1 commit' : commits.length + ' commits'), el('ul', { class: 'body' }, ...items));
  }

  function box(state, view, one, i) {
    const id = 'box' + i;
    const two = one.before ? el('div', { class: 'two' },
      el('div', {}, el('h4', {}, 'Before'), el('p', {}, one.before)), el('div', {}, el('h4', {}, 'After'), el('p', {}, one.after))) : null;
    return el('details', { class: 'card', 'data-id': id },
      el('summary', {}, el('span', { class: 'muted count' }, (i + 1) + ' of ' + view.boxes.length), el('h3', {}, one.title)),
      el('div', { class: 'body' }, two, ...one.files.map((f) => fileCard(state, f, view.head)), commitList(state, one.commits, id + 'c')));
  }

  const note = (text) => el('p', { class: 'muted' }, text);

  function ticketParts(ticket) {
    if (ticket.state === 'none') return [note('No ticket is linked to this pull request, so nothing is checked against one.')];
    if (ticket.state === 'not_read') return [note('The ticket could not be read, so it was not checked.')];
    const title = ticket.url ? link(ticket.title ? ticket.title : 'Ticket', ticket.url) : el('span', { class: 'strong' }, ticket.title);
    const rows = ticket.points.map((p) => {
      const where = p.change ? 'Change ' + p.change : 'No change adds it';
      return el('li', { class: 'point' }, el('span', { class: 'status ' + p.state }, p.status),
        el('div', {}, el('p', {}, p.text), note(p.note ? where + ' · ' + p.note : where)));
    });
    return [el('p', {}, title), rows.length ? el('ul', {}, ...rows) : null];
  }

  function answerLine(ticket) {
    const state = ticket ? ticket.state : '';
    if (state !== 'read') return [];
    const met = ticket.points.filter((p) => p.state === 'met').length;
    const counted = ticket.points.length ? met + ' of ' + ticket.points.length + ' points are met.' : '';
    const said = ticket.answer ? ticket.answer : counted;
    return said ? [el('h4', {}, 'Does it do what the ticket asks?'), el('p', {}, said)] : [];
  }

  function pictureOf(state) {
    const wanted = [state.showPicture, state.view.picture, UI.walkthroughPicture].every(Boolean);
    const drawn = wanted ? UI.walkthroughPicture(state.view.picture) : null;
    return drawn ? drawn.element : null;
  }

  function newCommits(state) {
    if (!state.since) return 'New commits since this was made';
    return state.since + (state.since === 1 ? ' new commit' : ' new commits') + ' since this was made';
  }

  function done(state) {
    const view = state.view;
    const main = el('section', { class: 'card', 'aria-label': 'Walkthrough' },
      el('div', { class: 'head' }, el('h2', { tabindex: '-1' }, 'Walkthrough'), el('span', { class: 'muted' }, 'Written for ' + view.head.slice(0, 7))));
    if (state.stale) main.append(el('div', { class: 'foot' }, el('span', {}, newCommits(state)), button('Update', state.create)));
    const short = view.notRead.length ? note('Too long to read in full: ' + view.notRead.join(', ')) : null;
    main.append(el('h3', { class: 'sub' }, 'Summary'),
      el('div', { class: 'body' }, ...[el('p', {}, view.summary), ...answerLine(view.ticket), pictureOf(state), short, unreadParts(view)].filter(given)));
    if (view.ticket) main.append(el('h3', { class: 'sub' }, 'Ticket'), el('div', { class: 'body' }, ...ticketParts(view.ticket).filter(given)));
    if (view.outOfScope.length) {
      main.append(el('h3', { class: 'sub' }, 'Potentially out of scope'), el('div', { class: 'body' },
        note('The ticket and the description do not mention these.'),
        el('ul', {}, ...view.outOfScope.map((o) => el('li', { class: 'scope' }, el('code', {}, o.path), fileLink(state, o.path), el('span', {}, o.text))))));
    }
    return [main, ...view.boxes.map((one, i) => box(state, view, one, i))];
  }

  const card = (...children) => el('div', { class: 'card' }, el('div', { class: 'foot' }, ...children));

  function unreadParts(view) {
    const some = view.unread;
    if (!some || !some.length) return null;
    const named = some.length === 1 ? 'Part ' + some[0] : 'Parts ' + some.slice(0, -1).join(', ') + ' and ' + some[some.length - 1];
    return note(named + ' of ' + view.parts + ' of the AI answer could not be read.');
  }

  function refocus(element, held, phase, moved) {
    const same = Array.from(element.querySelectorAll('button')).find((b) => b.textContent === held.textContent);
    if (same) return same.focus();
    const card = held.tagName === 'SUMMARY' && element.querySelector('details[data-id="' + held.parentNode.dataset.id + '"] > summary');
    if (card) return card.focus();
    const next = moved && element.querySelector(phase === 'done' ? 'h2' : 'button');
    if (next) next.focus();
  }

  function draw(state) {
    if (state.phase === 'start') return [el('div', { class: 'row' }, button('Create walkthrough', state.create))];
    if (state.phase === 'waiting') return [card(el('span', {}, WRITING), button('Cancel', state.cancel))];
    if (state.phase === 'failed') {
      const failed = card(el('span', { role: 'alert' }, state.message), button('Try again', state.create));
      return state.view ? [failed, ...done(state)] : [failed];
    }
    return done(state);
  }

  UI.walkthrough = {
    styles: STYLES,
    mount(parent) {
      const style = el('style', {}, STYLES);
      const element = el('div', { class: 'w' });
      // outside the part that is replaced, so a screen reader hears the change
      const live = el('div', { class: 'hidden', role: 'status' });
      parent.append(style, live, element);
      let was = '';
      return {
        element,
        update(state) {
          const open = new Set(Array.from(element.querySelectorAll('details[open]'), (d) => d.dataset.id));
          const active = element.getRootNode().activeElement;
          const held = element.contains(active) ? active : null;
          element.replaceChildren(...draw(state));
          element.querySelectorAll('details').forEach((d) => { d.open = open.has(d.dataset.id); });
          if (state.phase === 'waiting') live.textContent = WRITING;
          else if (state.phase !== 'done') live.textContent = '';
          else if (was === 'waiting') live.textContent = 'Walkthrough ready';
          if (held) refocus(element, held, state.phase, state.phase !== was);
          was = state.phase;
        },
        destroy() { style.remove(); live.remove(); element.remove(); }
      };
    }
  };
})(typeof self === 'undefined' ? globalThis : self);
