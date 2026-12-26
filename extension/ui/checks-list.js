// The Checks tab's list: what was checked, what was not, and why, from the review file's checks, conventions and files.
// The pane it goes in is a shadow root, so the styles come with it. The colour names are the pane's.
// PRRUI.markdown loads after this file, so it is only used when something is drawn.
(function (root) {
  'use strict';
  const UI = (root.PRRUI = root.PRRUI || {});
  if (UI.checksList) return;
  const SHOWN = 3;
  const UNREAD_SHOWN = 5;
  const POINTS = { missing: ['Missing', 'broken'], partly: ['Partly', 'not_applicable'], unsure: ['Unsure', 'not_applicable'], met: ['Met', 'followed'] };
  const SECOND_CHECKS = ['final check', 'verifier', 'writer'];
  const NOTHING_TO_READ = /^no changed files of this kind\.?$/i;
  const NONE = 'No conventions are set up, so none were checked.';
  const STATES = {
    followed: ['Followed', 'M8 16A8 8 0 1 1 8 0a8 8 0 0 1 0 16Zm3.78-9.72a.751.751 0 0 0-.018-1.042.751.751 0 0 0-1.042-.018L6.75 9.19 5.28 7.72a.751.751 0 0 0-1.042.018.751.751 0 0 0-.018 1.042l2 2a.75.75 0 0 0 1.06 0Z'],
    broken: ['Broken', 'M2.343 13.657A8 8 0 1 1 13.658 2.343 8 8 0 0 1 2.343 13.657ZM6.03 4.97a.751.751 0 0 0-1.042.018.751.751 0 0 0-.018 1.042L6.94 8 4.97 9.97a.749.749 0 0 0 .326 1.275.749.749 0 0 0 .734-.215L8 9.06l1.97 1.97a.749.749 0 0 0 1.275-.326.749.749 0 0 0-.215-.734L9.06 8l1.97-1.97a.749.749 0 0 0-.326-1.275.749.749 0 0 0-.734.215L8 6.94Z'],
    not_applicable: ['Does not apply', 'M8 0a8 8 0 1 1 0 16A8 8 0 0 1 8 0ZM1.5 8a6.5 6.5 0 1 0 13 0 6.5 6.5 0 0 0-13 0Zm9.78-2.22-5.5 5.5a.749.749 0 0 1-1.275-.326.749.749 0 0 1 .215-.734l5.5-5.5a.751.751 0 0 1 1.042.018.751.751 0 0 1 .018 1.042Z'],
    tool: ['Checked by a tool', 'M0 2.75C0 1.784.784 1 1.75 1h12.5c.966 0 1.75.784 1.75 1.75v10.5A1.75 1.75 0 0 1 14.25 15H1.75A1.75 1.75 0 0 1 0 13.25Zm1.75-.25a.25.25 0 0 0-.25.25v10.5c0 .138.112.25.25.25h12.5a.25.25 0 0 0 .25-.25V2.75a.25.25 0 0 0-.25-.25ZM7.25 8a.749.749 0 0 1-.22.53l-2.25 2.25a.749.749 0 0 1-1.275-.326.749.749 0 0 1 .215-.734L5.44 8 3.72 6.28a.749.749 0 0 1 .326-1.275.749.749 0 0 1 .734.215l2.25 2.25c.141.14.22.331.22.53Zm1.5 1.5h3a.75.75 0 0 1 0 1.5h-3a.75.75 0 0 1 0-1.5Z']
  };
  const HOVER = 'var(--bgColor-muted,var(--c-subtle,#f6f8fa))';
  const CSS = [
    '.prr-checks-list{container-type:inline-size}.prr-checks-list [hidden]{display:none!important}',
    '.prr-checked{margin:16px 0 0;padding:0;list-style:none;border:1px solid var(--c-line);border-radius:6px;overflow:hidden}',
    '.prr-checked>li{padding:8px 16px;border-top:1px solid var(--c-line)}.prr-checked>li:first-child{border-top:0}.prr-checked>li.prr-conv{padding:0}.prr-checked:has(.prr-toggle)>li:not(.prr-conv,.prr-open-row){padding-left:40px}',
    '.prr-checked .top{display:flex;flex-wrap:wrap;justify-content:space-between;gap:4px 16px}.prr-checked .name{font-weight:600}.prr-checked .top>.side{margin-left:auto;white-space:nowrap}',
    '.prr-checked .side,.prr-checked .note,.prr-checked .titles,.prr-none{color:var(--c-muted)}',
    '.prr-checked .note,.prr-checked .titles{margin:4px 0 0;padding:0;font-size:12px;list-style:none}.prr-checked .titles>li+li{margin-top:4px}.prr-none{margin:16px 0 0}',
    '.prr-checked button{font:inherit;color:inherit;text-align:left;cursor:pointer}',
    '.prr-checked .prr-toggle,.prr-checked .prr-item-head{display:flex;gap:8px;width:100%;margin:0;padding:8px 16px;border:0;background:none}',
    '.prr-checked .prr-toggle{align-items:center;flex-wrap:wrap}.prr-toggle .name{white-space:nowrap}.prr-toggle .side{margin-left:auto;text-align:right;white-space:nowrap}',
    '.prr-checked button.prr-toggle:hover,.prr-checked button.prr-item-head:hover{background:' + HOVER + '}',
    '.prr-checked button:focus-visible{outline:2px solid var(--focus-outlineColor,#0969da);outline-offset:-2px}',
    '.prr-checked svg{flex:none;fill:currentColor}.prr-toggle>svg,.prr-item-head>svg,.prr-gap{flex:none;width:16px;margin-top:2px;color:var(--c-muted)}',
    '.prr-conv>.note,.prr-conv>.titles{padding:0 16px 0 40px;margin:0 0 8px}.prr-conv>.titles+.prr-more{margin:0 0 8px 40px}',
    '.prr-checked>li.prr-open-row{padding:0}.prr-open-row>.prr-toggle+.note{margin-top:-4px}.prr-open-row>.note,.prr-open-row>.titles,.prr-open-row>.titles+.prr-more{padding:0 16px 0 40px;margin:0 0 8px}.prr-open-row>button.prr-more{margin-left:40px;padding:0}',
    '.prr-open-row>.note+.titles,.prr-conv>.note+.titles{margin-top:-4px}.prr-checked button.prr-local{text-align:left;margin:0}.prr-local-text{color:var(--c-fg);overflow-wrap:anywhere}',
    '.prr-point .note{margin:0;padding:0 16px 8px 40px;font-size:12px;color:var(--c-muted)}.prr-point .prr-item-head{padding-bottom:4px}',
    '.prr-checked a{color:var(--c-link,var(--fgColor-accent,#0969da));text-decoration:none}.prr-checked a:hover{text-decoration:underline}.prr-checked a:focus-visible{outline:2px solid var(--focus-outlineColor,#0969da);outline-offset:1px}',
    '.prr-checked code{overflow-wrap:break-word}.prr-unread{margin:4px 0 0;padding:0;list-style:none;font-size:12px;color:var(--c-muted)}.prr-unread>li+li{margin-top:4px}',
    '.prr-conv-body{border-top:1px solid var(--c-line)}',
    '.prr-conv-body h2.prr-group{display:flex;gap:8px;margin:0;padding:8px 16px;font-size:12px;line-height:16px;font-weight:600;background:' + HOVER + ';border-bottom:1px solid var(--c-line)}',
    '.prr-group .n{font-weight:400;color:var(--c-muted)}.prr-conv-body section+section h2.prr-group{border-top:1px solid var(--c-line)}',
    '.prr-items{margin:0;padding:0;list-style:none}.prr-items>li+li{border-top:1px solid var(--c-line)}',
    '.prr-item-head{align-items:flex-start}.prr-item-title{flex:1;min-width:0}',
    '.prr-state{display:inline-flex;flex:none;align-items:center;gap:4px;font-size:12px;line-height:20px;color:var(--c-muted);white-space:nowrap}',
    '.prr-state[data-state=followed] svg{color:var(--c-ok,#1a7f37)}.prr-state[data-state=broken]{color:var(--c-bad,#d1242f);font-weight:600}',
    '.prr-item-text{padding:8px 16px 12px 40px}.prr-item-findings{margin:-4px 0 0;padding:0 16px 8px 40px;list-style:none;font-size:12px;color:var(--c-muted)}',
    '.prr-checked button.prr-more{display:inline-flex;align-items:center;min-height:24px;margin:4px 0 0;padding:0;border:0;background:none;font-size:12px;color:var(--c-link,var(--fgColor-accent,#0969da))}',
    '.prr-checked button.prr-more:hover{text-decoration:underline}.prr-checked button.prr-more:focus-visible{outline-offset:2px}',
    '@container (max-width:440px){.prr-item-head{flex-wrap:wrap;row-gap:0}.prr-item-title{flex-basis:calc(100% - 24px)}.prr-item-head>.prr-state{margin-left:24px}}',
    '.prr-again{font:inherit;font-weight:500;height:32px;padding:0 12px;margin-top:8px;box-sizing:border-box;border:1px solid var(--c-line);border-radius:6px;background:var(--bgColor-muted,#f6f8fa);color:var(--c-fg);cursor:pointer}.prr-again:hover{background:var(--button-default-bgColor-hover,#eff2f5)}.prr-again:active{background:var(--button-default-bgColor-active,#e6eaef)}.prr-again:focus-visible{outline:2px solid var(--focus-outlineColor,#0969da);outline-offset:2px}[data-color-mode=dark] .prr-again{background:var(--bgColor-muted,#212830)}[data-color-mode=dark] .prr-again:hover{background:var(--button-default-bgColor-hover,#262c36)}[data-color-mode=dark] .prr-again:active{background:var(--button-default-bgColor-active,#2a313c)}'
  ].join('');

  const el = (...args) => UI.kit.el(...args);
  const plural = (n) => UI.kit.plural(n, 'comment', 'comments');
  const inline = (node, words) => UI.markdown.inline(node, words);

  // What a set of findings came to. map: finding id -> GitHub comment id, or null when GitHub has not been read.
  function countWords(ids, total, map) {
    if (!total) return 'No comments';
    if (!map || !ids.length) return total + ' found';
    const there = ids.filter((id) => map.has(id)).length;
    return there === total ? plural(there) : there + ' of ' + total + ' on GitHub';
  }

  // an older helper sends titles, a newer one findings
  const findingsOf = (check) => ((check && (check.findings || check.titles)) || []).map((f) => (typeof f === 'string' ? { title: f } : f));
  const idsOf = (check) => (check && check.ids) || findingsOf(check).map((f) => f.id).filter(Boolean);
  const totalOf = (check) => (check && typeof check.found_count === 'number' ? check.found_count : findingsOf(check).length);

  function stateMark(state) {
    const key = STATES[state] ? state : 'not_applicable';
    // the kit's icon with this state's shape in it
    const svg = UI.kit.icon('check');
    svg.setAttribute('width', '14');
    svg.setAttribute('height', '14');
    svg.firstChild.setAttribute('d', STATES[key][1]);
    return el('span', { class: 'prr-state', 'data-state': key }, svg, STATES[key][0]);
  }

  // A button that shows and hides a region, which is built the first time it is opened.
  function disclosure(attrs, label, build) {
    const bodyId = UI.kit.id('prr-open');
    const head = el('button', { type: 'button', 'aria-expanded': 'false', 'aria-controls': bodyId, ...attrs }, UI.kit.icon('closed'), ...label);
    const body = el('div', { id: bodyId, hidden: true });
    head.addEventListener('click', () => {
      const open = body.hidden;
      if (open && !body.firstChild) body.append(build());
      body.hidden = !open;
      head.setAttribute('aria-expanded', String(open));
      head.firstChild.replaceWith(UI.kit.icon(open ? 'open' : 'closed'));
    });
    return { head, body };
  }

  // Items past the first `shown` wait behind a button that says how many there are.
  function showAll(list, shown) {
    const items = Array.from(list.children);
    if (items.length <= shown) return [list];
    items.slice(shown).forEach((item) => { item.hidden = true; });
    list.id = UI.kit.id('prr-list');
    const all = 'Show all ' + items.length;
    const more = el('button', { type: 'button', class: 'prr-more', 'aria-expanded': 'false', 'aria-controls': list.id }, all);
    more.addEventListener('click', () => {
      const open = more.getAttribute('aria-expanded') !== 'true';
      items.slice(shown).forEach((item) => { item.hidden = !open; });
      more.setAttribute('aria-expanded', String(open));
      more.textContent = open ? 'Show fewer' : all;
    });
    return [list, more];
  }

  // What depends on GitHub's comments: drawn now, and again when they are read. view = {map, base, redraws}.
  function live(view, node, draw) {
    view.redraws.push(() => draw(node));
    draw(node);
    return node;
  }
  const sideOf = (view, check, attrs) => live(view, el('span', { class: 'side', ...attrs }), (n) => { n.textContent = countWords(idsOf(check), totalOf(check), view.map); });

  function textInPlace(view, finding, words) {
    const bodyId = UI.kit.id('prr-text');
    const open = view.opened.has(finding.id);
    const head = el('button', { type: 'button', class: 'prr-more prr-local', 'aria-expanded': String(open), 'aria-controls': bodyId }, words);
    const body = el('div', { id: bodyId, class: 'prr-local-text', hidden: !open });
    const fill = async () => {
      body.textContent = '';
      const text = await view.textOf(finding.id);
      body.replaceChildren(text ? UI.markdown(text) : el('p', {}, 'The text could not be read.'));
    };
    head.addEventListener('click', () => {
      const show = body.hidden;
      body.hidden = !show;
      head.setAttribute('aria-expanded', String(show));
      if (show) { view.opened.add(finding.id); fill(); } else view.opened.delete(finding.id);
    });
    if (open) fill();
    return [head, body];
  }

  // A finding's title, as a link to its comment when GitHub has one.
  function title(view, tag, attrs, finding, before) {
    return live(view, el(tag, attrs), (node) => {
      const comment = view.map && view.base && finding.id ? view.map.get(finding.id) : null;
      const had = node.contains(node.getRootNode().activeElement);
      // read from GitHub and not there: the title opens the finding's text in place
      const local = !comment && view.map && finding.id && view.textOf;
      const words = inline(comment ? el('a', { href: view.base + '#r' + comment }) : el('span', {}), finding.title);
      // a link inside a link is left as its words
      if (comment || local) words.querySelectorAll('a').forEach((a) => a.replaceWith(...a.childNodes));
      node.replaceChildren(...(before ? [before] : []), ...(local ? textInPlace(view, finding, words) : [words]));
      if (had) node.querySelector('a, button')?.focus();
    });
  }

  function findingTitles(view, findings) {
    if (!findings.length) return [];
    return showAll(el('ul', { class: 'titles' }, ...findings.map((f) => title(view, 'li', {}, f))), SHOWN);
  }

  const notesOf = (notes) => notes.filter(Boolean).map((note) => el('p', { class: 'note' }, note));

  function row(name, side, notes, more) {
    return el('li', {}, el('div', { class: 'top' }, el('span', { class: 'name' }, name), typeof side === 'string' ? el('span', { class: 'side' }, side) : side),
      ...notesOf(notes), ...(more || []));
  }

  // A row whose name opens what it looked at.
  function openRow(cls, name, side, notes, titles, build) {
    const open = disclosure({ class: 'prr-toggle' }, [el('span', { class: 'name' }, name), side], build);
    return el('li', { class: cls }, open.head, ...notesOf(notes), ...titles, open.body);
  }

  function conventionItem(view, c) {
    const item = el('li', {});
    const label = [inline(el('span', { class: 'prr-item-title' }), c.title), stateMark(c.state)];
    if (c.text) {
      const open = disclosure({ class: 'prr-item-head' }, label, () => el('div', { class: 'prr-item-text' }, UI.markdown(c.text)));
      item.append(open.head, open.body);
    } else item.append(el('div', { class: 'prr-item-head' }, el('span', { class: 'prr-gap', 'aria-hidden': 'true' }), ...label));
    const found = c.state === 'broken' ? findingsOf(c) : [];
    if (found.length) item.append(el('ul', { class: 'prr-item-findings', 'aria-label': 'Findings' }, ...found.map((f) => title(view, 'li', {}, f, 'Finding: '))));
    return item;
  }

  function group(view, name, list) {
    return el('section', {}, el('h2', { class: 'prr-group' }, name, el('span', { class: 'n' }, String(list.length))),
      el('ul', { class: 'prr-items' }, ...list.map((c) => conventionItem(view, c))));
  }

  function grouped(view, list) {
    const sections = new Map();
    list.filter((c) => c.state !== 'broken').forEach((c) => {
      const name = c.section || '';
      if (!sections.has(name)) sections.set(name, []);
      sections.get(name).push(c);
    });
    const broken = list.filter((c) => c.state === 'broken');
    const rest = sections.size > 1 || !sections.has('') ? 'Other conventions' : 'Conventions';
    return el('div', { class: 'prr-conv-body' }, broken.length ? group(view, 'Broken', broken) : null,
      ...Array.from(sections, ([name, rows]) => group(view, name || rest, rows)));
  }

  function conventionsRow(view, check, conventions) {
    const list = conventions.list || [];
    const held = typeof conventions.count === 'number' ? conventions.count : null;
    const ran = !check || check.state === 'ran';
    const side = check && !ran ? (check.state === 'skipped' ? 'Not run' : 'Not checked') : null;
    const note = check ? check.note || (!ran && conventions.note) : '';
    const findings = findingsOf(check);
    if (!list.length) {
      const item = row('Conventions', side || (check ? sideOf(view, check) : ''), [note], findingTitles(view, findings));
      if (held !== null && ran) item.firstChild.after(el('p', { class: 'note' }, UI.kit.plural(held, 'convention', 'conventions') + ' checked. This review did not save which.'));
      return item;
    }
    const broken = list.filter((c) => c.state === 'broken');
    const summary = (held === null ? list.length : held) + ' checked, ' + (broken.length || 'none') + ' broken';
    // the summary already says this much
    const said = /^\d+ of \d+ broken$/.test(String(note || '').trim()) ? '' : note;
    const named = new Set(broken.flatMap((c) => findingsOf(c).map((f) => f.id || f.title)));
    return openRow('prr-conv', 'Conventions', el('span', { class: 'side' }, side || summary), Array.from(new Set([said, conventions.note])),
      findingTitles(view, findings.filter((f) => !named.has(f.id || f.title) && !named.has(f.title))), () => grouped(view, list));
  }

  function pointsSummary(points) {
    const of = (state) => points.filter((p) => p.state === state).length;
    return [of('met') + ' of ' + points.length + (points.length === 1 ? ' point met' : ' points met'),
      ...['partly', 'missing', 'unsure'].filter(of).map((state) => of(state) + ' ' + state)].join(', ');
  }

  function pointItem(point) {
    const [word, look] = POINTS[point.state] || POINTS.unsure;
    const mark = stateMark(look);
    mark.lastChild.textContent = word;
    return el('li', { class: 'prr-point' }, el('div', { class: 'prr-item-head' }, el('span', { class: 'prr-gap', 'aria-hidden': 'true' }),
      inline(el('span', { class: 'prr-item-title' }), point.text), mark), point.note ? inline(el('p', { class: 'note' }), point.note) : null);
  }

  // unmet first
  function ticketRow(view, check, points) {
    const order = Object.keys(POINTS);
    const rank = (p) => (order.includes(p.state) ? order.indexOf(p.state) : order.indexOf('unsure'));
    const sorted = points.slice().sort((a, b) => rank(a) - rank(b));
    const side = !check || check.state === 'ran' ? (check ? sideOf(view, check) : el('span', { class: 'side' })) : el('span', { class: 'side' }, 'Not checked');
    return openRow('prr-open-row', check ? check.name : 'Ticket', side, [pointsSummary(points), check && check.note],
      findingTitles(view, findingsOf(check)), () => el('div', { class: 'prr-conv-body' }, el('ul', { class: 'prr-items' }, ...sorted.map(pointItem))));
  }

  function filesRow(files) {
    const unread = files.not_read || [];
    const missed = typeof files.not_read_count === 'number' ? files.not_read_count : unread.length;
    const total = files.total || missed;
    if (!total) return null;
    const list = el('ul', { class: 'prr-unread', 'aria-label': 'Not read' }, ...unread.map((f) => el('li', {}, el('code', {}, f.path), f.why ? ' ' + f.why : '')));
    const rest = missed - unread.length;
    return row('Files', (total - missed) + ' of ' + total + ' read', [unread.length ? 'Not read:' : ''],
      unread.length ? [...showAll(list, UNREAD_SHOWN), ...notesOf([rest > 0 ? rest + ' more are not listed here.' : ''])] : []);
  }

  function notNeededRow(checks) {
    const names = () => el('div', { class: 'prr-conv-body' }, el('ul', { class: 'prr-items' },
      ...checks.map((c) => el('li', { class: 'prr-point' }, el('div', { class: 'prr-item-head' }, el('span', { class: 'prr-gap', 'aria-hidden': 'true' }),
        el('span', { class: 'prr-item-title' }, c.name)), c.note ? el('p', { class: 'note' }, c.note) : null))));
    return openRow('prr-open-row', 'Checks not needed (' + checks.length + ')', null, [], [], names);
  }

  // data: {checks: [{name, state, note, findings: [{id, title}], ids, found_count}], conventions: {state, note, count, list} | null,
  //        files: {total, not_read_count, not_read: [{path, why}]}, ticket: {points} | null}, base: the Files changed address.
  // conventions.list: [{title, state, section, text, findings}]. The element has setComments(map), see countWords.
  function build(data, handlers) {
    const view = { map: null, base: data.base || '', redraws: [], opened: new Set(), textOf: handlers && handlers.textOf };
    const conventions = data.conventions || {};
    const wrap = el('div', { class: 'prr-checks-list' });
    if (conventions.state === 'not_loaded') {
      // only another run loads them, so the button says it runs one
      const again = el('button', { type: 'button', class: 'prr-again' }, 'Run AI review again');
      again.addEventListener('click', () => handlers.tryAgain());
      wrap.append(el('p', { class: 'prr-none' }, 'The conventions could not be loaded' + (conventions.note ? ': ' + conventions.note : '.')), again);
    }
    const used = conventions.state === 'used';
    const called = (c) => String(c.name).trim().toLowerCase();
    const listed = (conventions.list || []).length;
    const points = (data.ticket && data.ticket.points) || [];
    const failed = [], ran = [], last = [], notNeeded = [];
    let hasConventions = false, hasTicket = false;
    (data.checks || []).forEach((c) => {
      const name = called(c);
      if (name === 'walkthrough') return;
      if (SECOND_CHECKS.includes(name)) {
        if (c.state === 'failed') failed.push(row(c.name, 'Not checked', ['The comments were not checked a second time.', c.note]));
        return;
      }
      const isConventions = used && name === 'conventions';
      const idle = c.state === 'skipped' || (c.state === 'ran' && NOTHING_TO_READ.test(String(c.note || '').trim()) && !totalOf(c));
      if (idle && !(isConventions && (listed || c.state === 'skipped'))) { notNeeded.push(c); return; }
      const into = c.state === 'failed' ? failed : name === 'lint' || name === 'other comments' ? last : ran;
      if (isConventions) { hasConventions = true; into.push(conventionsRow(view, c, conventions)); return; }
      if (name === 'ticket' && points.length) { hasTicket = true; into.push(ticketRow(view, c, points)); return; }
      const side = c.state === 'ran' ? sideOf(view, c) : 'Not checked';
      into.push(row(c.name, side, [c.note], findingTitles(view, findingsOf(c))));
    });
    const held = listed || typeof conventions.count === 'number';
    if (used && held && !hasConventions && !(data.checks || []).some((c) => called(c) === 'conventions')) ran.unshift(conventionsRow(view, null, conventions));
    if (points.length && !hasTicket) ran.push(ticketRow(view, null, points));
    const files = filesRow(data.files || {});
    const rows = [...failed, ...ran, ...last, files, notNeeded.length ? notNeededRow(notNeeded) : null].filter(Boolean);
    wrap.append(rows.length ? el('ul', { class: 'prr-checked' }, ...rows) : el('p', { class: 'prr-none' }, 'This review does not say what was checked.'));
    if (conventions.state === 'none') wrap.append(el('p', { class: 'prr-none' }, NONE));
    wrap.setComments = (map) => { view.map = map; view.redraws.forEach((draw) => draw()); };
    return wrap;
  }

  UI.checksList = { build, countWords, CSS };
})(typeof self !== 'undefined' ? self : globalThis);
