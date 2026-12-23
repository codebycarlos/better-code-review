// ui/bar.js: the review bar above the first diff, one line in the look of a GitHub box that opens to the file groups.
// Contract: PRRUI.bar = { mount(parent, ctx) -> { update(data), destroy(), element } }, and every string reaches the page as text.
(function (root) {
  'use strict';
  const UI = (root.PRRUI = root.PRRUI || {});
  const HASH = /^[0-9a-f]{64}$/;
  const COMPARE = /^\/[\w.-]+\/[\w.-]+\/compare\/[0-9a-f]{40}\.\.[0-9a-f]{40}$/;
  const PANEL = 'prr-bar-panel';
  const LIGHT = '--b-fg:var(--fgColor-default,#1f2328);--b-muted:var(--fgColor-muted,#59636e);--b-bg:var(--bgColor-muted,#f6f8fa);--b-panel:var(--bgColor-default,#fff);'
    + '--b-line:var(--borderColor-default,#d1d9e0);--b-soft:var(--borderColor-muted,#d1d9e0b3);--b-link:var(--fgColor-accent,#0969da);'
    + '--b-btn:var(--button-default-bgColor-rest,#f6f8fa);--b-btnline:var(--button-default-borderColor-rest,#d1d9e0);--b-btnhover:var(--button-default-bgColor-hover,#eff2f5);'
    + '--b-hover:var(--control-transparent-bgColor-hover,#818b981a);--b-off:var(--fgColor-disabled,#818b98);--b-neutral:var(--bgColor-neutral-muted,#818b981f);--b-focus:var(--focus-outlineColor,#0969da)';
  const DARK = '--b-fg:var(--fgColor-default,#f0f6fc);--b-muted:var(--fgColor-muted,#9198a1);--b-bg:var(--bgColor-muted,#151b23);--b-panel:var(--bgColor-default,#0d1117);'
    + '--b-line:var(--borderColor-default,#3d444d);--b-soft:var(--borderColor-muted,#3d444db3);--b-link:var(--fgColor-accent,#4493f8);'
    + '--b-btn:var(--button-default-bgColor-rest,#212830);--b-btnline:var(--button-default-borderColor-rest,#3d444d);--b-btnhover:var(--button-default-bgColor-hover,#262c36);'
    + '--b-hover:var(--control-transparent-bgColor-hover,#656c7633);--b-off:var(--fgColor-disabled,#656c76);--b-neutral:var(--bgColor-neutral-muted,#656c7633);--b-focus:var(--focus-outlineColor,#4493f8)';
  const CSS = ':host{display:block}'
    + '.b{' + LIGHT + ';box-sizing:border-box;border:1px solid var(--b-line);border-radius:6px;background:var(--b-bg);color:var(--b-fg);'
    + 'font:12px/20px -apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans",Helvetica,Arial,sans-serif;overflow-wrap:anywhere}'
    + '@media (prefers-color-scheme:dark){.b{' + DARK + '}}'
    + ':host-context([data-color-mode=dark]) .b{' + DARK + '}'
    + ':host-context([data-color-mode=light]) .b{' + LIGHT + '}'
    + '.b *{box-sizing:border-box}'
    + '.line{display:flex;align-items:center;flex-wrap:wrap;gap:4px 8px;min-height:38px;padding:4px 8px 4px 4px}'
    + '.toggle{display:inline-flex;align-items:center;gap:6px;flex:none;height:28px;padding:0 8px;border:0;border-radius:6px;background:transparent;color:var(--b-fg);font:600 14px/20px inherit;font-family:inherit;cursor:pointer}'
    + '.toggle:hover{background:var(--b-hover)}'
    + '.chev{flex:none;width:7px;height:7px;margin:0 2px 0 1px;border:solid var(--b-muted);border-width:0 2px 2px 0;transform:rotate(-45deg);transition:transform .1s}'
    + '.toggle[aria-expanded=true] .chev{transform:rotate(45deg)}'
    + '.sum{flex:1 1 auto;min-width:0;color:var(--b-muted)}.sum strong{font-weight:600;color:var(--b-fg)}'
    + '.part+.part::before{content:"\\00b7";margin:0 6px;color:var(--b-muted)}'
    + 'code{font:12px ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}.sum code{color:var(--b-fg)}'
    + 'a{color:var(--b-link);text-decoration:none}a:hover{text-decoration:underline}'
    + '.btn{flex:none;height:28px;padding:0 12px;border:1px solid var(--b-btnline);border-radius:6px;background:var(--b-btn);color:var(--b-fg);font:500 12px/20px inherit;font-family:inherit;white-space:nowrap;cursor:pointer}'
    + '.btn:hover{background:var(--b-btnhover)}.btn:disabled{color:var(--b-off);cursor:default}.btn:disabled:hover{background:var(--b-btn)}'
    + 'button:focus-visible,a:focus-visible{outline:2px solid var(--b-focus);outline-offset:-2px;border-radius:6px}'
    + '.panel{padding:12px 16px 16px;border-top:1px solid var(--b-line);border-radius:0 0 6px 6px;background:var(--b-panel)}'
    + '.acts{display:flex;align-items:center;gap:8px;margin:0 0 12px}.said{color:var(--b-muted)}'
    + '.groups{display:grid;grid-template-columns:repeat(auto-fill,minmax(340px,1fr));gap:16px 24px;margin:0;padding:0;list-style:none}'
    + '.gh{display:flex;align-items:baseline;flex-wrap:wrap;gap:0 8px}.gn{font-weight:600;font-size:14px}.gm,.fm,.why{color:var(--b-muted)}'
    + '.why{margin:0 0 4px}.files{margin:0;padding:0;list-style:none}.files li{display:flex;align-items:baseline;gap:8px}'
    + '.files a{min-width:0;display:inline-block;line-height:24px}.fm{flex:none;white-space:nowrap}'
    + '.more{margin:16px 0 0;padding:12px 0 0;border-top:1px solid var(--b-soft)}.more h3{margin:0 0 4px;font-size:12px;font-weight:600}'
    + '.more ul{margin:0;padding-left:20px}.more code{padding:.1em .3em;border-radius:6px;background:var(--b-neutral)}'
    + '[hidden]{display:none!important}';

  const el = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  };
  const obj = (v) => Object(v);
  const str = (v) => (typeof v === 'string' ? v : '');
  const list = (v) => (Array.isArray(v) ? v : []);

  // plain text with `code` spans
  function inline(parent, text) {
    String(text).split(/(`[^`\n]+`)/).forEach((piece) => {
      if (!piece) return;
      const quoted = piece.length > 2 ? piece.startsWith('`') : false;
      parent.appendChild(quoted ? el('code', '', piece.slice(1, -1)) : document.createTextNode(piece));
    });
    return parent;
  }

  function reviewedPart(given) {
    const r = obj(given);
    const part = el('span', 'part');
    part.dataset.part = 'reviewed';
    part.append(str(r.text));
    if (str(r.sha)) part.appendChild(el('code', '', str(r.sha)));
    part.append(str(r.tail));
    return part;
  }

  function compareLink(given) {
    const address = str(obj(given).compare);
    if (!COMPARE.test(address)) return null;
    const part = el('span', 'part');
    const a = el('a', '', 'See what changed');
    a.href = address;
    part.dataset.part = 'compare';
    part.appendChild(a);
    return part;
  }

  function fileRow(file, ctx) {
    const li = el('li');
    const code = el('code');
    str(file.path).split(/(?<=\/)/).forEach((piece, i) => {
      if (i) code.appendChild(el('wbr'));
      code.append(piece);
    });
    const hash = str(file.hash);
    if (HASH.test(hash)) {
      const a = el('a');
      a.href = '#diff-' + hash;
      a.appendChild(code);
      a.addEventListener('click', () => ctx.onFile(str(file.path)));
      li.appendChild(a);
    } else li.appendChild(code);
    if (str(file.meta)) li.appendChild(el('span', 'fm', str(file.meta)));
    return li;
  }

  function groupItem(group, ctx) {
    const li = el('li', 'g');
    const head = el('div', 'gh');
    head.appendChild(el('span', 'gn', str(group.title)));
    if (str(group.meta)) head.appendChild(el('span', 'gm', str(group.meta)));
    li.appendChild(head);
    if (str(group.why)) li.appendChild(el('p', 'why', str(group.why)));
    const files = el('ul', 'files');
    list(group.files).forEach((file) => files.appendChild(fileRow(obj(file), ctx)));
    li.appendChild(files);
    return li;
  }

  function more(title, lines, name) {
    const box = el('div', 'more');
    box.dataset.section = name;
    box.appendChild(el('h3', '', title));
    const ul = el('ul');
    lines.forEach((line) => ul.appendChild(inline(el('li'), str(line))));
    box.appendChild(ul);
    return box;
  }

  function mount(parent, given) {
    const ctx = obj(given);
    const rootNode = parent.getRootNode();
    const inShadow = rootNode.nodeType === 11;
    const holder = inShadow ? rootNode : document.head;
    const style = el('style', '', CSS);
    style.setAttribute('data-prr-ui', 'bar');
    holder.appendChild(style);

    const box = el('section', 'b');
    box.setAttribute('aria-label', 'AI review');
    box.dataset.prrBar = '';
    const line = el('div', 'line');
    const toggle = el('button', 'toggle');
    toggle.type = 'button';
    toggle.setAttribute('aria-controls', PANEL);
    const chev = el('span', 'chev');
    chev.setAttribute('aria-hidden', 'true');
    toggle.append(chev, el('span', '', 'AI review'));
    const sum = el('span', 'sum');
    const next = el('button', 'btn next', 'Next unviewed file');
    next.type = 'button';
    line.append(toggle, sum, next);
    const panel = el('div', 'panel');
    panel.id = PANEL;
    const acts = el('div', 'acts');
    const copy = el('button', 'btn copy', 'Copy prompt to address for all');
    copy.type = 'button';
    const said = el('span', 'said');
    said.setAttribute('role', 'status');
    acts.append(copy, said);
    const rest = el('div', 'rest');
    panel.append(acts, rest);
    box.append(line, panel);
    parent.appendChild(box);

    let open = ctx.open === true;
    let last = '';
    function show() {
      toggle.setAttribute('aria-expanded', String(open));
      panel.hidden = !open;
    }
    toggle.addEventListener('click', () => { open = !open; show(); ctx.onToggle(open); });
    next.addEventListener('click', () => ctx.onNext());
    copy.addEventListener('click', async () => {
      said.textContent = 'Copying';
      said.textContent = await ctx.onCopy();
    });
    show();

    function update(data) {
      const d = obj(data);
      const now = JSON.stringify(d);
      if (now === last) return;
      last = now;
      const parts = [];
      const comments = el('span', 'part');
      comments.dataset.part = 'comments';
      comments.appendChild(el('strong', '', str(d.comments)));
      if (str(d.words)) comments.append(' ' + str(d.words));
      parts.push(comments);
      if (d.reviewed) parts.push(reviewedPart(d.reviewed));
      const compare = compareLink(d.reviewed);
      if (compare) parts.push(compare);
      if (str(d.viewed)) {
        const viewed = el('span', 'part', str(d.viewed));
        viewed.dataset.part = 'viewed';
        parts.push(viewed);
      }
      sum.replaceChildren(...parts);
      const n = obj(d.next);
      next.hidden = n.show !== true;
      next.disabled = n.disabled === true;
      next.textContent = str(n.label);
      acts.hidden = !(d.copy > 0);
      const out = [];
      const groups = list(d.groups);
      if (groups.length) {
        const ol = el('ol', 'groups');
        groups.forEach((group) => ol.appendChild(groupItem(obj(group), ctx)));
        out.push(ol);
      }
      if (list(d.changes).length) out.push(more('What users will see', list(d.changes), 'changes'));
      if (list(d.notChecked).length) out.push(more('Not checked', list(d.notChecked), 'not-checked'));
      rest.replaceChildren(...out);
      const empty = acts.hidden ? out.length === 0 : false;
      toggle.disabled = empty;
      chev.hidden = empty;
      if (empty) panel.hidden = true; else show();
    }
    function destroy() { box.remove(); style.remove(); }
    return { update, destroy, element: box };
  }

  UI.bar = { mount };
})(self);
