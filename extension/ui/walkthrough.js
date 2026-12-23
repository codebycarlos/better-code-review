// ui/walkthrough.js: the folded walkthrough of the change, in the look of a GitHub box with a chevron header.
// Contract: PRRUI.walkthrough = { mount(parent, ctx) -> { update(data), destroy(), element } }
// ctx.filesUrl: the Files changed path the file links go to.
// data: { part, reviewHead, pageHead, detailed, anchors, unplaced }
//   part: the helper's `walkthrough` part
//   detailed: show the detailed block when the review has one
//   anchors: path -> sha256 of the path, the id of its diff on Files changed
// Review text is untrusted: textContent only.
(function (root) {
  'use strict';
  const UI = (root.PRRUI = root.PRRUI || {});
  const HASH = /^[0-9a-f]{64}$/;
  const SHA = /^[0-9a-f]{40}$/;
  const ADVICE = { read: 'Read', skim: 'Skim', skip: 'Skip' };
  const LIGHT = '--w-fg:var(--fgColor-default,#1f2328);--w-muted:var(--fgColor-muted,#59636e);--w-bg:var(--bgColor-default,#fff);--w-head:var(--bgColor-muted,#f6f8fa);--w-line:var(--borderColor-default,#d1d9e0);'
    + '--w-link:var(--fgColor-accent,#0969da);--w-attn:var(--fgColor-attention,#9a6700);--w-attnbg:var(--bgColor-attention-muted,#fff8c5);--w-attnline:var(--borderColor-attention-muted,#d4a72c66);'
    + '--w-ok:var(--fgColor-success,#1a7f37);--w-warn:var(--fgColor-severe,#bc4c00);--w-neutral:var(--bgColor-neutral-muted,#818b981f);--w-focus:var(--focus-outlineColor,#0969da)';
  const DARK = '--w-fg:var(--fgColor-default,#f0f6fc);--w-muted:var(--fgColor-muted,#9198a1);--w-bg:var(--bgColor-default,#0d1117);--w-head:var(--bgColor-muted,#151b23);--w-line:var(--borderColor-default,#3d444d);'
    + '--w-link:var(--fgColor-accent,#4493f8);--w-attn:var(--fgColor-attention,#d29922);--w-attnbg:var(--bgColor-attention-muted,#bb800926);--w-attnline:var(--borderColor-attention-muted,#bb800966);'
    + '--w-ok:var(--fgColor-success,#3fb950);--w-warn:var(--fgColor-severe,#f0883e);--w-neutral:var(--bgColor-neutral-muted,#656c7633);--w-focus:var(--focus-outlineColor,#4493f8)';
  const CSS = ':host{display:block}'
    + '.w{' + LIGHT + ';box-sizing:border-box;margin:16px 0;border:1px solid var(--w-line);border-radius:6px;background:var(--w-bg);color:var(--w-fg);'
    + 'font:14px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans",Helvetica,Arial,sans-serif;overflow-wrap:anywhere}'
    + '@media (prefers-color-scheme:dark){.w{' + DARK + '}}'
    + ':host-context([data-color-mode=dark]) .w,:is([data-color-mode=dark],[data-theme=dark]) .w{' + DARK + '}'
    + ':host-context([data-color-mode=light]) .w,:is([data-color-mode=light],[data-theme=light]) .w{' + LIGHT + '}'
    + '.w *{box-sizing:border-box}'
    + ':where(.w) summary{display:flex;align-items:center;gap:8px;cursor:pointer;list-style:none;user-select:none}:where(.w) summary::-webkit-details-marker{display:none}'
    + ':where(.w) summary:focus-visible,:where(.w) a:focus-visible{outline:2px solid var(--w-focus);outline-offset:-2px}'
    + '.head{padding:8px 16px;background:var(--w-head);border-radius:6px;font-size:14px;font-weight:600}details[open]>.head{border-bottom:1px solid var(--w-line);border-radius:6px 6px 0 0}'
    + '.chev{flex:none;width:7px;height:7px;margin:0 4px 0 3px;border:solid var(--w-muted);border-width:0 2px 2px 0;transform:rotate(-45deg);transition:transform .1s}details[open]>summary>.chev{transform:rotate(45deg)}'
    + '.sub{margin-left:auto;font-size:12px;font-weight:400;color:var(--w-muted)}'
    + '.body{padding:16px}.body>*:first-child{margin-top:0}.body>*:last-child{margin-bottom:0}'
    + '.note{margin:0 0 16px;padding:8px 12px;border:1px solid var(--w-attnline);border-radius:6px;background:var(--w-attnbg);color:var(--w-fg)}'
    + '.story{margin:0 0 16px}h4{margin:16px 0 8px;font-size:12px;font-weight:600;color:var(--w-muted)}'
    + 'ol,ul{margin:0;padding-left:24px}li{margin:0 0 8px}li:last-child{margin-bottom:0}'
    + ':where(.w) a{color:var(--w-link);text-decoration:none}:where(.w) a:hover{text-decoration:underline}'
    + 'code{font:12px ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;background:var(--w-neutral);padding:.2em .4em;border-radius:6px}'
    + '.line{display:block;color:var(--w-muted);font-size:12px}.tag{display:inline-block;margin-left:6px;padding:0 6px;border:1px solid var(--w-line);border-radius:2em;font-size:12px;line-height:18px;color:var(--w-muted)}'
    + '.inner{margin-top:16px;border:1px solid var(--w-line);border-radius:6px}.inner>.head{font-size:12px;border-radius:6px}.inner[open]>.head{border-radius:6px 6px 0 0}'
    + '.rows{list-style:none;padding:0}.rows li{padding-bottom:8px;border-bottom:1px solid var(--w-line)}.rows li:last-child{border-bottom:0;padding-bottom:0}'
    + '.ba{display:grid;grid-template-columns:auto 1fr;gap:0 8px;margin:4px 0 0}.ba dt{color:var(--w-muted)}.ba dd{margin:0}'
    + '.status{font-weight:600}.status[data-s="Met"]{color:var(--w-ok)}.status[data-s="Partly"]{color:var(--w-attn)}.status[data-s="Not found"]{color:var(--w-warn)}'
    + '.count{margin:0 0 8px}.none{color:var(--w-muted);margin:0}';

  const el = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  };
  const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);
  const isObject = (v) => typeof v === 'object' ? v !== null : false;
  const obj = (v) => (isObject(v) ? v : {});
  const rowsOf = (v) => (Array.isArray(v) ? v.filter(isObject) : []);
  const str = (v) => (typeof v === 'string' ? v : '');
  const short = (sha) => sha.slice(0, 7);

  // plain text with `code` spans
  function inline(parent, text) {
    String(text).split(/(`[^`\n]+`)/).forEach((piece) => {
      if (!piece) return;
      const quoted = piece.length > 2 ? piece.startsWith('`') : false;
      parent.appendChild(quoted ? el('code', '', piece.slice(1, -1)) : document.createTextNode(piece));
    });
    return parent;
  }
  // GitHub's chevron-right, drawn with borders so no SVG namespace is needed
  function chevron() {
    const mark = el('span', 'chev');
    mark.setAttribute('aria-hidden', 'true');
    return mark;
  }
  // a <details> with a header row (chevron, title, a muted line on the right); returns [box, sub, body]
  function folder(cls, title) {
    const box = el('details', cls);
    const head = el('summary', 'head');
    const sub = el('span', 'sub');
    head.append(chevron(), el('span', '', title), sub);
    const body = el('div', 'body');
    box.append(head, body);
    return [box, sub, body];
  }

  function fileLink(path, anchors, base) {
    const code = el('code', '', path);
    const hash = str(obj(anchors)[path]);
    const target = HASH.test(hash) ? base : '';
    if (!target.startsWith('/')) return code;
    const a = el('a');
    a.href = target + '#diff-' + hash;
    a.appendChild(code);
    return a;
  }

  function staleNote(data, out) {
    const seen = str(data.reviewHead), now = str(data.pageHead);
    const known = SHA.test(seen) ? SHA.test(now) : false;
    if (!known) return;
    if (seen === now) return;
    const note = el('p', 'note', 'This walkthrough is for commit ' + short(seen) + '. The pull request is now at ' + short(now) + '.');
    note.setAttribute('role', 'note');
    out.appendChild(note);
  }

  function readingList(rows, anchors, base, out) {
    if (!rows.length) return;
    out.appendChild(el('h4', '', 'Reading order'));
    const ol = el('ol');
    rows.forEach((row) => {
      const li = el('li');
      const path = str(row.path);
      if (path) li.appendChild(fileLink(path, anchors, base));
      if (ADVICE[row.advice]) li.appendChild(el('span', 'tag', ADVICE[row.advice]));
      const repeats = str(row.text).startsWith(str(row.title));
      const words = (repeats ? [str(row.text)] : [str(row.title), str(row.text)]).filter(Boolean).join(': ');
      if (words) li.appendChild(inline(el('span', 'line'), words));
      ol.appendChild(li);
    });
    out.appendChild(ol);
  }

  function chapterList(rows, out) {
    if (!rows.length) return;
    out.appendChild(el('h4', '', 'Chapters'));
    const ul = el('ul');
    rows.forEach((row) => {
      const li = el('li');
      if (str(row.sha)) li.append(el('code', '', str(row.sha)), ' ');
      li.appendChild(inline(el('strong'), str(row.title)));
      if (str(row.text)) li.appendChild(inline(el('span', 'line'), str(row.text)));
      const files = Array.isArray(row.files) ? row.files.length : 0;
      if (files) li.appendChild(el('span', 'line', plural(files, 'file', 'files')));
      ul.appendChild(li);
    });
    out.appendChild(ul);
  }

  function changeRows(rows) {
    const ul = el('ul', 'rows');
    rows.forEach((c) => {
      const li = el('li');
      const where = str(c.file) + (c.line ? ':' + c.line : '');
      if (where) li.appendChild(el('code', '', where));
      if (str(c.kind)) li.appendChild(el('span', 'tag', str(c.kind)));
      const dl = el('dl', 'ba');
      [['Before', c.before], ['After', c.after]].forEach(([label, value]) => {
        if (!str(value)) return;
        dl.append(el('dt', '', label), inline(el('dd'), str(value)));
      });
      li.appendChild(dl);
      ul.appendChild(li);
    });
    return ul;
  }

  function criteriaRows(rows) {
    const ul = el('ul', 'rows');
    rows.forEach((c) => {
      const li = el('li');
      if (str(c.status)) {
        const s = el('span', 'status', str(c.status));
        s.dataset.s = str(c.status);
        li.append(s, ': ');
      }
      inline(li, str(c.text));
      if (str(c.reason)) li.appendChild(inline(el('span', 'line'), str(c.reason)));
      ul.appendChild(li);
    });
    return ul;
  }

  const TITLES = { changes: 'What users will see differently', criteria: 'Ticket criteria met', surprises: 'Surprises', untested: 'Untested', declined: 'Not checked', unplaced: 'Findings with no line' };
  function section(out, name, node) {
    node.dataset.section = name;
    out.append(el('h4', '', TITLES[name]), node);
  }

  function seenList(rows, out) {
    if (!rows.length) return;
    const ul = el('ul', 'rows');
    rows.forEach((c) => {
      const li = el('li');
      if (str(c.what)) li.appendChild(inline(el('strong'), str(c.what)));
      const dl = el('dl', 'ba');
      [['Before', c.before], ['After', c.after]].forEach(([label, value]) => {
        if (!str(value)) return;
        dl.append(el('dt', '', label), inline(el('dd'), str(value)));
      });
      if (dl.children.length) li.appendChild(dl);
      ul.appendChild(li);
    });
    section(out, 'changes', ul);
  }

  function criteriaCount(rows, out) {
    if (!rows.length) return;
    const met = rows.filter((c) => c.status === 'Met').length;
    const box = el('div');
    box.appendChild(el('p', 'count', met + ' of ' + rows.length + ' met'));
    const open = rows.filter((c) => c.status !== 'Met');
    if (open.length) box.appendChild(criteriaRows(open));
    section(out, 'criteria', box);
  }

  function surpriseList(rows, anchors, base, out) {
    const said = rows.filter((s) => str(s.text));
    if (!said.length) return;
    const ul = el('ul');
    said.forEach((s) => {
      const li = inline(el('li'), str(s.text));
      if (str(s.path)) {
        const where = el('span', 'line');
        where.appendChild(fileLink(str(s.path), anchors, base));
        if (s.line > 0) where.append(' line ' + s.line);
        li.appendChild(where);
      }
      ul.appendChild(li);
    });
    section(out, 'surprises', ul);
  }

  function untestedList(paths, anchors, base, out) {
    if (!paths.length) return;
    const box = el('div');
    box.appendChild(el('p', 'count', 'No changed test names ' + (paths.length === 1 ? 'this file.' : 'these files.')));
    const ul = el('ul');
    paths.forEach((path) => {
      const li = el('li');
      li.appendChild(fileLink(path, anchors, base));
      ul.appendChild(li);
    });
    box.appendChild(ul);
    section(out, 'untested', box);
  }

  function declinedList(rows, out) {
    const said = rows.filter((d) => str(d.subject) + str(d.reason));
    if (!said.length) return;
    const ul = el('ul');
    said.forEach((d) => {
      const li = el('li');
      if (str(d.subject)) li.appendChild(inline(el('strong'), str(d.subject)));
      if (str(d.reason)) li.appendChild(inline(el('span', 'line'), str(d.reason)));
      ul.appendChild(li);
    });
    section(out, 'declined', ul);
  }

  function unplacedList(rows, out) {
    const said = rows.filter((f) => str(f.headline));
    if (!said.length) return;
    const ul = el('ul');
    said.forEach((f) => {
      const li = el('li');
      if (str(f.word)) li.append(el('span', 'status', str(f.word)), ': ');
      inline(li, str(f.headline));
      ul.appendChild(li);
    });
    section(out, 'unplaced', ul);
  }

  function detailedBox(more, out, wasOpen) {
    const changes = rowsOf(more.changes), criteria = rowsOf(more.criteria);
    if (!changes.length) {
      if (!criteria.length) return;
    }
    const [box, , body] = folder('inner', 'Detailed walkthrough');
    box.dataset.prrDetailed = '';
    box.open = wasOpen;
    if (changes.length) body.append(el('h4', '', 'What changes'), changeRows(changes));
    if (criteria.length) body.append(el('h4', '', 'Ticket checklist'), criteriaRows(criteria));
    out.appendChild(box);
  }

  function mount(parent, ctx) {
    const base = str(obj(ctx).filesUrl);
    const rootNode = parent.getRootNode();
    const inShadow = rootNode.nodeType === 11;
    const holder = rootNode === document ? document.head : (inShadow ? rootNode : parent);
    const style = el('style', '', CSS);
    style.setAttribute('data-prr-ui', 'walkthrough');
    holder.appendChild(style);
    const wrap = el('div', 'w-host');
    const [box, sub, inside] = folder('w', "AI walkthrough");
    box.dataset.prrWalkthrough = '';
    wrap.appendChild(box);
    parent.appendChild(wrap);

    // Only the body is redrawn, so both folds keep their open state across updates.
    function update(data) {
      const d = obj(data);
      const part = obj(d.part);
      const out = el('div');
      staleNote(d, out);
      if (str(part.story)) out.appendChild(inline(el('p', 'story'), str(part.story)));
      const reading = rowsOf(part.reading), chapters = rowsOf(part.chapters);
      seenList(rowsOf(part.changes), out);
      readingList(reading, d.anchors, base, out);
      chapterList(chapters, out);
      criteriaCount(rowsOf(obj(part.detailed).criteria), out);
      surpriseList(rowsOf(part.surprises), d.anchors, base, out);
      untestedList((Array.isArray(part.untested) ? part.untested : []).map(str).filter(Boolean), d.anchors, base, out);
      declinedList(rowsOf(part.declined), out);
      unplacedList(rowsOf(d.unplaced), out);
      const old = inside.querySelector('[data-prr-detailed]');
      const wasOpen = old ? old.open : false;
      if (d.detailed === true) detailedBox(obj(part.detailed), out, wasOpen);
      if (!out.children.length) out.appendChild(el('p', 'none', 'This review has no walkthrough.'));
      const bits = [];
      const named = reading.filter((r) => str(r.path)).length;
      if (named) bits.push(plural(named, 'file', 'files') + ' to read');
      if (chapters.length) bits.push(plural(chapters.length, 'chapter', 'chapters'));
      sub.textContent = bits.join(', ');
      inside.replaceChildren(...out.childNodes);
    }
    function destroy() { wrap.remove(); style.remove(); }
    return { update, destroy, element: wrap };
  }

  UI.walkthrough = { mount };
})(self);
