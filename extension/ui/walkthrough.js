// The walkthrough under the pull request description
(function (root) {
  'use strict';
  const UI = (root.PRRUI = root.PRRUI || {});
  const LIGHT = '--w-fg:var(--fgColor-default,#1f2328);--w-muted:var(--fgColor-muted,#59636e);--w-bg:var(--bgColor-default,#fff);--w-head:var(--bgColor-muted,#f6f8fa);--w-line:var(--borderColor-default,#d1d9e0);--w-link:var(--fgColor-accent,#0969da);--w-attn:var(--fgColor-attention,#9a6700);--w-ok:var(--fgColor-success,#1a7f37);--w-focus:var(--focus-outlineColor,#0969da);--w-btn:var(--button-default-bgColor-rest,#f6f8fa);--w-add:var(--diffBlob-additionLine-bgColor,#dafbe1);--w-add-num:var(--diffBlob-additionNum-bgColor,#aceebb);--w-del-num:var(--diffBlob-deletionNum-bgColor,#ffcecb);--w-del:var(--diffBlob-deletionLine-bgColor,#ffebe9);--w-kw:var(--color-prettylights-syntax-keyword,#cf222e);--w-str:var(--color-prettylights-syntax-string,#0a3069);--w-con:var(--color-prettylights-syntax-constant,#0550ae);--w-com:var(--color-prettylights-syntax-comment,#59636e);--w-fn:var(--color-prettylights-syntax-entity,#6639ba);';
  const DARK = '--w-fg:var(--fgColor-default,#f0f6fc);--w-muted:var(--fgColor-muted,#9198a1);--w-bg:var(--bgColor-default,#0d1117);--w-head:var(--bgColor-muted,#151b23);--w-line:var(--borderColor-default,#3d444d);--w-link:var(--fgColor-accent,#4493f8);--w-attn:var(--fgColor-attention,#d29922);--w-ok:var(--fgColor-success,#3fb950);--w-focus:var(--focus-outlineColor,#4493f8);--w-btn:var(--button-default-bgColor-rest,#212830);--w-add:var(--diffBlob-additionLine-bgColor,#12261e);--w-add-num:var(--diffBlob-additionNum-bgColor,#1c4328);--w-del-num:var(--diffBlob-deletionNum-bgColor,#542426);--w-del:var(--diffBlob-deletionLine-bgColor,#25171c);--w-kw:var(--color-prettylights-syntax-keyword,#ff7b72);--w-str:var(--color-prettylights-syntax-string,#a5d6ff);--w-con:var(--color-prettylights-syntax-constant,#79c0ff);--w-com:var(--color-prettylights-syntax-comment,#9198a1);--w-fn:var(--color-prettylights-syntax-entity,#d2a8ff);';
  const WRITING = 'AI is writing the walkthrough…';
  const QUEUED = 'Waiting to start the walkthrough…';
  const STYLES = [
    // positioned, so GitHub's timeline line passes under the cards, not over them
    ':host{display:block;position:relative;margin:16px 0 0;scroll-margin-top:80px}',
    '.w{' + LIGHT + 'font:14px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans",Helvetica,Arial,sans-serif;color:var(--w-fg);text-align:left;overflow-wrap:anywhere}',
    '@media (prefers-color-scheme:dark){.w{' + DARK + '}}',
    ':host-context([data-color-mode=dark]) .w,:is([data-color-mode=dark],[data-theme=dark]) .w{' + DARK + '}',
    ':host-context([data-color-mode=light]) .w,:is([data-color-mode=light],[data-theme=light]) .w{' + LIGHT + '}',
    '.card{border:1px solid var(--w-line);border-radius:6px;background:var(--w-bg);margin:0 0 12px;overflow:hidden}.w>:last-child{margin-bottom:0}',
    'h2,h3,h4,p,ul{margin:0;padding:0;font-size:14px}ul{list-style:none}',
    '.head,.sub,.foot{display:flex;flex-wrap:wrap;gap:4px 12px;align-items:center;justify-content:space-between;padding:8px 16px}',
    '.head{justify-content:flex-start;flex-wrap:nowrap;box-sizing:border-box;min-height:44px}.head h2{margin-right:auto}.head>span{min-width:0}.head>.fold{flex:none}.head+.foot{border-top:1px solid var(--w-line)}.head~.body{border-top:1px solid var(--w-line)}.head~.sub+.body{border-top:0}',
    '.fold{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;padding:0}.fold::before{content:"";width:6px;height:6px;border:solid var(--w-muted);border-width:2px 0 0 2px;transform:translateY(1px) rotate(45deg)}.fold.shut::before{border-width:0 2px 2px 0;transform:translateY(-2px) rotate(45deg)}',
    'button.go{font-size:inherit;font-weight:400;line-height:inherit;color:var(--w-link);background:none;border:0;border-radius:6px;padding:0}button.go:hover{text-decoration:underline}',
    '.head,.sub{font-weight:600}.head{background:var(--w-head)}.sub{border-top:1px solid var(--w-line);padding-bottom:0}.sub+.body{padding-top:8px}',
    '.act{justify-content:flex-start}.attn{box-shadow:inset 4px 0 0 var(--w-attn);font-weight:600}',
    '.change{margin:0;border:0;border-top:1px solid var(--w-line);border-radius:0}',
    '.body{padding:12px 16px;display:flex;flex-direction:column;gap:8px}',
    '.answer{display:flex;flex-direction:column;gap:4px;margin-top:8px}.body>:last-child,.body li:last-child{margin-bottom:0;padding-bottom:0}',
    '.muted{color:var(--w-muted);font-weight:400}.strong{font-weight:600}',
    'a{color:var(--w-link);text-decoration:none}a:hover{text-decoration:underline}',
    'button{font-family:inherit;font-size:12px;font-weight:500;line-height:20px;color:var(--w-fg);background:var(--w-btn);border:1px solid var(--w-line);border-radius:6px;padding:3px 12px;cursor:pointer}',
    ':is(button,a,summary,h2,.picture,.code):focus-visible{outline:2px solid var(--w-focus);outline-offset:-2px}',
    '.row{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center}',
    '.scope{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:4px 12px;padding:8px 0;border-top:1px solid var(--w-line)}.scope{align-items:baseline}.scope code{justify-self:start;padding:0;background:none}.scope span{grid-column:1/-1}',
    'summary{display:flex;gap:8px;align-items:flex-start;box-sizing:border-box;min-height:44px;padding:12px 16px;cursor:pointer;list-style:none;background:var(--w-head)}summary::-webkit-details-marker{display:none}',
    'summary::before{content:"";flex:none;width:6px;height:6px;margin-top:8px;border:solid var(--w-muted);border-width:0 2px 2px 0;transform:rotate(-45deg)}details[open]>summary::before{transform:rotate(45deg)}',
    'details[open]>summary{border-bottom:1px solid var(--w-line)}',
    '.two{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px}',
    '.file{border:1px solid var(--w-line);border-radius:6px;overflow:hidden}.file .foot{background:var(--w-head);border-bottom:1px solid var(--w-line)}',
    '.code{overflow-x:auto;font:12px/20px ui-monospace,SFMono-Regular,Menlo,monospace}.code table{border-collapse:collapse;min-width:100%}',
    '.code td{white-space:pre;padding:0 8px;overflow-wrap:normal}.code td.n{color:var(--w-muted);text-align:right;width:1%}tr.add{background:var(--w-add)}tr.del{background:var(--w-del)}tr.add td.n{background:var(--w-add-num);color:var(--w-fg)}tr.del td.n{background:var(--w-del-num);color:var(--w-fg)}',
    '.more{padding:8px 16px}.code+.more{border-top:1px solid var(--w-line)}',
    '.kw{color:var(--w-kw)}.str{color:var(--w-str)}.con{color:var(--w-con)}.com{color:var(--w-com)}.fn{color:var(--w-fn)}',
    'code{font:12px ui-monospace,SFMono-Regular,Menlo,monospace;background:var(--w-head);border-radius:6px;padding:0 4px}',
    '.point{display:grid;grid-template-columns:90px 1fr;gap:8px;padding:8px 0;border-top:1px solid var(--w-line)}',
    '.status{font-weight:600}.status::before{display:inline-block;width:16px}.status.met::before{content:"\\2713";color:var(--w-ok)}.status.partly::before,.status.missing::before{content:"\\25B2";font-size:11px;color:var(--w-attn)}.status.unsure::before{content:"?";color:var(--w-muted)}',
    'ul.body a{text-decoration:underline}.count{flex:none}.picture{overflow-x:auto}.pic{display:block;margin:0 auto;max-width:100%;height:auto;font:12px/1 -apple-system,"Segoe UI",sans-serif}',
    '.pic .node{fill:var(--w-head);stroke:var(--w-line)}.pic .node.new{stroke:var(--w-link)}.pic .name{fill:var(--w-fg)}.pic .flag{fill:var(--w-link);font-weight:600}',
    '.pic .arrow{fill:none;stroke:var(--w-muted)}.pic .tip{fill:var(--w-muted)}.pic .back{fill:var(--w-bg)}.pic .on{fill:var(--w-muted)}',
    '.hidden{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}'
  ].join('\n');

  const given = (c) => ![null, undefined, ''].includes(c);
  function el(tag, attrs, ...children) {
    const node = document.createElement(tag);
    Object.entries(Object.assign({}, attrs)).forEach(([k, v]) => node.setAttribute(k, v));
    node.append(...children.filter(given));
    return node;
  }
  const button = (name, run, attrs) => { const b = el('button', Object.assign({ type: 'button' }, attrs), name); b.addEventListener('click', run); return b; };
  // AI and ticket words: `code` is drawn as code, and markup stays text
  function said(tag, attrs, text) {
    const node = el(tag, attrs);
    if (UI.markdown) return UI.markdown.inline(node, text);
    node.append(text);
    return node;
  }
  const link = (name, href, label) => el('a', Object.assign({ href }, label ? { 'aria-label': label } : {}), name);

  // GitHub names each file in Files changed by the SHA-256 of its path
  function fileLink(state, path, name) {
    const a = link(name || 'View in Files changed', state.repoUrl + '/pull/' + state.pr + '/files', name ? null : 'View in Files changed: ' + path);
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
      if (mark === '@') return el('tr', {}, el('td', { class: 'n' }, '…'), el('td', {}, el('span', { class: 'hidden' }, 'lines left out')));
      const [cls, said] = ROW.has(mark) ? ROW.get(mark) : ROW.get(' ');
      return el('tr', cls ? { class: cls } : {}, el('td', { class: 'n' }, String(number)),
        el('td', {}, el('span', { 'aria-hidden': 'true' }, mark + ' '), said ? el('span', { class: 'hidden' }, said + ': ') : null, ...colours(text)));
    });
    const code = rows.length ? el('div', { class: 'code', tabindex: '0', role: 'group', 'aria-label': 'Lines of ' + file.path }, el('table', {}, el('tbody', {}, ...rows))) : null;
    return el('div', { class: 'file' },
      el('div', { class: 'foot' }, el('span', {}, el('code', {}, file.path)), el('span', { class: 'row' }, fileLink(state, file.path), whole)),
      code, file.more ? el('p', { class: 'more muted' }, file.more + (file.more === 1 ? ' more changed line' : ' more changed lines') + ' in Files changed') : null);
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
      el('div', {}, el('h4', {}, 'Before'), said('p', {}, one.before)), el('div', {}, el('h4', {}, 'After'), said('p', {}, one.after))) : null;
    return el('details', { class: 'card change', 'data-id': id },
      el('summary', {}, el('span', { class: 'muted count' }, 'Change ' + (i + 1) + ' of ' + view.boxes.length), said('h3', {}, one.title)),
      el('div', { class: 'body' }, two, ...one.files.map((f) => fileCard(state, f, view.head)), commitList(state, one.commits, id + 'c')));
  }

  const note = (text) => el('p', { class: 'muted' }, text);

  // opens the box of one change and goes to it
  function goTo(change) {
    const go = button('Go to change ' + change, () => {
      const box = go.getRootNode().querySelector('details[data-id="box' + (change - 1) + '"]');
      box.open = true;
      box.querySelector('summary').focus();
    }, { class: 'go', 'data-id': 'go' + change });
    return go;
  }

  // "No change does this" is true only of a point that is not here
  function where(point) {
    const lead = point.change ? goTo(point.change) : point.state === 'missing' ? 'No change does this' : null;
    const parts = [lead, point.note ? said('span', {}, point.note) : null].filter(Boolean);
    return parts.length ? el('p', { class: 'muted' }, parts[0], parts[1] ? ' · ' : null, parts[1]) : null;
  }

  function ticketParts(ticket) {
    const answer = answerLine(ticket);
    if (ticket.state === 'none') return [note('No ticket is linked to this pull request, so nothing is checked against one.')];
    if (ticket.state === 'not_read') return [note('The ticket could not be read, so it was not checked.')];
    const title = ticket.url ? link(ticket.title ? ticket.title : 'Ticket', ticket.url) : el('span', { class: 'strong' }, ticket.title);
    const rows = ticket.points.map((p) => {
      const row = el('li', { class: 'point' }, el('span', { class: 'status ' + p.state }, p.status),
        el('div', {}, said('p', {}, p.text), where(p)));
      return row;
    });
    return [el('p', {}, title), answer.length ? el('div', { class: 'answer' }, ...answer) : null, rows.length ? el('ul', {}, ...rows) : null];
  }

  function answerLine(ticket) {
    const state = ticket ? ticket.state : '';
    if (state !== 'read') return [];
    const met = ticket.points.filter((p) => p.state === 'met').length;
    const counted = ticket.points.length ? met + ' of ' + ticket.points.length + ' points are met.' : '';
    const answer = ticket.answer ? ticket.answer : counted;
    return answer ? [el('h4', {}, 'Does it do what the ticket asks?'), said('p', {}, answer)] : [];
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

  // one row under the heading: a failed run, or new commits
  const line = (words, name, run, ...more) => el('div', { class: 'foot act' }, ...[words, run && button(name, run), ...more].filter(Boolean));
  // with nothing to write one with, the row says why and where to change that
  const noAi = (state) => (state.create || !state.preferences ? [] : [el('span', { class: 'muted' }, 'No connected AI can write one.'), button('Open Preferences', state.preferences)]);
  const failure = (state) => line(el('span', { role: 'alert' }, state.message), 'Try again', state.retry || state.create, state.dismiss && button('Dismiss', state.dismiss), ...(state.retry ? [] : noAi(state)));
  const stale = (state) => {
    const row = line(el('span', {}, newCommits(state)), 'Update walkthrough', state.create, ...noAi(state));
    row.classList.add('attn');
    return row;
  };
  const waiting = (state) => line(el('span', {}, state.queued ? QUEUED : WRITING, el('span', { class: 'muted' }, ' This can take a few minutes.')), 'Cancel', state.cancel);
  const heading = (...rest) => el('div', { class: 'head' }, el('h2', { tabindex: '-1' }, 'Walkthrough'), ...rest);
  const section = (...children) => el('section', { class: 'card', 'aria-label': 'Walkthrough' }, ...children);

  function unreadParts(state) {
    const some = state.view.unread;
    if (!some || !some.length) return null;
    return el('p', { class: 'muted' }, 'Some of the AI answer could not be read, so points may be missing. ', state.create && !state.stale ? button('Write again', state.create, { 'data-id': 'again-partial' }) : null);
  }

  function notReadNote(state) {
    const paths = state.view.notRead;
    if (!paths.length) return null;
    return el('p', { class: 'muted' }, 'The AI did not read all of these files, so points may be missing: ', ...paths.flatMap((path, i) => [i ? ', ' : null, fileLink(state, path, path)]).filter(given));
  }

  function done(state) {
    const view = state.view;
    const folded = state.folded === true;
    const fold = button(null, () => state.fold(!folded), { class: folded ? 'fold shut' : 'fold', 'data-id': 'fold', 'aria-label': folded ? 'Unfold walkthrough' : 'Fold walkthrough' });
    const again = state.phase === 'done' && !state.stale && state.create ? button('Write again', state.create, { 'data-id': 'again' }) : null;
    const main = section(heading(el('span', { class: 'muted' }, 'Written for ' + view.head.slice(0, 7)), again, fold));
    if (state.phase === 'failed') main.append(failure(state));
    else if (state.phase === 'waiting') main.append(waiting(state));
    else if (state.stale) main.append(stale(state));
    if (folded) return [main];
    const summary = view.summary.split(/\n{2,}/).filter(Boolean).map((words) => said('p', {}, words));
    main.append(el('h3', { class: 'hidden' }, 'Summary'),
      el('div', { class: 'body' }, ...[...summary, pictureOf(state), notReadNote(state), unreadParts(state)].filter(given)));
    if (view.ticket) main.append(el('h3', { class: 'sub' }, 'Ticket'), el('div', { class: 'body' }, ...ticketParts(view.ticket).filter(given)));
    if (view.outOfScope.length) {
      const ticketed = view.ticket && view.ticket.state === 'read';
      main.append(el('h3', { class: 'sub' }, ticketed ? 'Changes the ticket did not ask for' : 'Changes the description does not mention'), el('div', { class: 'body' },
        ticketed ? note('The ticket and the description do not mention these.') : null,
        el('ul', {}, ...view.outOfScope.map((o) => el('li', { class: 'scope' }, el('code', {}, o.path), fileLink(state, o.path), said('span', {}, o.text))))));
    }
    main.append(...view.boxes.map((one, i) => box(state, view, one, i)));
    return [main];
  }

  // names a control across a redraw; a link's #diff part arrives later, so it is left out
  const keyOf = (n) => n.tagName + '|' + (n.dataset.id || n.getAttribute('aria-label') ||
    (n.tagName === 'SUMMARY' ? n.parentNode.dataset.id : (n.getAttribute('href') || '').split('#')[0] + n.textContent));
  const quietly = (node) => node.focus({ preventScroll: true });
  const STOPS = 'button,a,summary,[tabindex="0"]';

  function refocus(element, held, at, moved) {
    const same = Array.from(element.querySelectorAll(STOPS)).filter((n) => keyOf(n) === keyOf(held))[at];
    if (same) return quietly(same);
    // never to Cancel or Try again: a second Enter would press it
    const next = (moved || held.tagName === 'H2') && element.querySelector('h2');
    if (next) quietly(next);
  }

  function draw(state) {
    if (state.phase === 'start') return [];
    if (state.phase === 'done' || state.view) return done(state);
    const row = state.phase === 'waiting' ? waiting(state) : failure(state);
    return [section(heading(), row)];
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
      // kept here, so folding the walkthrough does not close the changes
      const open = new Set();
      return {
        element,
        update(state) {
          element.querySelectorAll('details').forEach((d) => { if (d.open) open.add(d.dataset.id); else open.delete(d.dataset.id); });
          const active = element.getRootNode().activeElement;
          const held = element.contains(active) ? active : null;
          const at = held ? Array.from(element.querySelectorAll(STOPS)).filter((n) => keyOf(n) === keyOf(held)).indexOf(held) : 0;
          element.replaceChildren(...draw(state));
          element.querySelectorAll('details').forEach((d) => { d.open = open.has(d.dataset.id); });
          if (state.phase === 'waiting') live.textContent = state.queued ? QUEUED : WRITING;
          else if (state.phase !== 'done') live.textContent = '';
          else if (was === 'waiting') live.textContent = 'Walkthrough ready';
          if (held) refocus(element, held, at, state.phase !== was);
          was = state.phase;
        },
        // after Go to walkthrough and its like: scrolled into view, the heading focused
        show(block) {
          parent.host.scrollIntoView({ block });
          const title = element.querySelector('h2');
          if (title) quietly(title);
        },
        destroy() { style.remove(); live.remove(); element.remove(); }
      };
    }
  };
})(typeof self === 'undefined' ? globalThis : self);
