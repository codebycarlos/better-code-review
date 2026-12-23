// Checks tab entry: row "AI review" in a suite "AI review" at the end of GitHub's list, and a pane beside GitHub's own.
// #ai-review selects it. The suite and the row carry the class names of one of GitHub's own suites, so GitHub's stylesheet
// draws them; the extension adds only its text, its icon and a focus ring.
// List or a suite to copy not found: nothing is added and data-prr-checks-state is no-anchor.
(function (PRR) {
  'use strict';
  if (PRR.checks) return;
  const A = PRR.anchors, K = A.checks;
  const HASH = '#ai-review';
  const PART_MESSAGE = 'review.part';
  const PARTS = ['summary', 'checked', 'details'];
  const MAX_PAGES = 200;
  const html = document.documentElement;
  const OURS = 'data-prr-checks';
  const NS = 'http://www.w3.org/2000/svg';
  const ICON = {
    success: 'M8 16A8 8 0 1 1 8 0a8 8 0 0 1 0 16Zm3.78-9.72a.751.751 0 0 0-.018-1.042.751.751 0 0 0-1.042-.018L6.75 9.19 5.28 7.72a.751.751 0 0 0-1.042.018.751.751 0 0 0-.018 1.042l2 2a.75.75 0 0 0 1.06 0Z',
    neutral: 'M8 0a8 8 0 1 1 0 16A8 8 0 0 1 8 0ZM1.5 8a6.5 6.5 0 1 0 13 0 6.5 6.5 0 0 0-13 0Zm9.78-2.22-5.5 5.5a.749.749 0 0 1-1.275-.326.749.749 0 0 1 .215-.734l5.5-5.5a.751.751 0 0 1 1.042.018.751.751 0 0 1 .018 1.042Z',
    alert: 'M6.457 1.047c.659-1.234 2.427-1.234 3.086 0l6.082 11.378A1.75 1.75 0 0 1 14.082 15H1.918a1.75 1.75 0 0 1-1.543-2.575Zm1.763.707a.25.25 0 0 0-.44 0L1.698 13.132a.25.25 0 0 0 .22.368h12.164a.25.25 0 0 0 .22-.368Zm.53 3.996v2.5a.75.75 0 0 1-1.5 0v-2.5a.75.75 0 0 1 1.5 0ZM9 11a1 1 0 1 1-2 0 1 1 0 0 1 2 0Z'
  };
  const PHRASE = { 'Request changes': 'Changes requested', Approve: 'Approved', Comment: 'Commented' };
  const DOC_CSS = '[data-prr-checks="group"] summary:focus-visible,[data-prr-checks="row"]:focus-visible{outline:2px solid var(--focus-outlineColor,#0969da);outline-offset:-2px}'
    + '[data-prr-checks="group"] svg.prr-checks-icon{fill:currentColor}';
  const LIGHT = '--c-fg:var(--fgColor-default,#1f2328);--c-muted:var(--fgColor-muted,#59636e);--c-bg:var(--bgColor-default,#fff);--c-line:var(--borderColor-default,#d1d9e0);'
    + '--c-attn:var(--fgColor-attention,#9a6700);--c-attnbg:var(--bgColor-attention-muted,#fff8c5);--c-attnline:var(--borderColor-attention-muted,#d4a72c66);--c-link:var(--fgColor-accent,#0969da)';
  const DARK = '--c-fg:var(--fgColor-default,#f0f6fc);--c-muted:var(--fgColor-muted,#9198a1);--c-bg:var(--bgColor-default,#0d1117);--c-line:var(--borderColor-default,#3d444d);'
    + '--c-attn:var(--fgColor-attention,#d29922);--c-attnbg:var(--bgColor-attention-muted,#bb800926);--c-attnline:var(--borderColor-attention-muted,#bb800966);--c-link:var(--fgColor-accent,#4493f8)';
  const PANE_CSS = ':host{display:block}.wrap{' + LIGHT + ';color:var(--c-fg);font:14px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans",Helvetica,Arial,sans-serif;overflow-wrap:anywhere;padding:16px 24px}'
    + '@media (prefers-color-scheme:dark){.wrap{' + DARK + '}}:host-context([data-color-mode=dark]) .wrap{' + DARK + '}:host-context([data-color-mode=light]) .wrap{' + LIGHT + '}'
    + '.wrap *{box-sizing:border-box}h1{margin:0;font-size:16px;font-weight:600;line-height:1.5}.status{margin:2px 0 0;font-size:12px;color:var(--c-muted)}'
    + 'code{font:12px ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;background:var(--bgColor-neutral-muted,#818b981f);padding:.2em .4em;border-radius:6px}'
    + '.warn{display:flex;gap:8px;align-items:flex-start;margin:16px 0 0;padding:8px 16px;color:var(--c-fg);background:var(--c-attnbg);border:1px solid var(--c-attnline);border-radius:6px}.warn svg{flex:none;margin-top:3px;fill:var(--c-attn)}'
    + '.box{margin:16px 0 0;padding:16px;border:1px solid var(--c-line);border-radius:6px;background:var(--c-bg)}.box>*:last-child{margin-bottom:0}'
    + '.summary .prr-strong{font-size:20px;line-height:1.25;margin-bottom:12px}'
    + 'h3{margin:0 0 8px;font-size:16px;font-weight:600}.findings ul{margin:0;padding:0;list-style:none}.findings li{display:flex;gap:8px;padding:6px 0;border-top:1px solid var(--c-line)}.findings li:first-child{border-top:0}'
    + '.findings a,.more a{color:var(--c-link);text-decoration:none}.findings a:hover,.more a:hover{text-decoration:underline}.findings .where{flex:none;font:12px ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}.findings .tier{flex:none;color:var(--c-muted);min-width:76px}'
    + '.muted{color:var(--c-muted)}.more{margin:16px 0 0}a:focus-visible,input:focus-visible,button:focus-visible,summary:focus-visible{outline:2px solid var(--focus-outlineColor,#0969da);outline-offset:2px}';

  let key = '', review = null, loading = null, failedAt = 0, running = false, again = false;
  const taken = [];
  let group = null, host = null, shown = '', parts = new Map(), partsFor = '';
  PRR.checks = { selected: () => (host ? host.isConnected : false) };

  const stamp = (state, detail) => {
    html.dataset.prrChecksState = state;
    if (detail) html.dataset.prrChecksDetail = String(detail).slice(0, 200); else delete html.dataset.prrChecksDetail;
  };
  const sha256 = async (text) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))).map((b) => b.toString(16).padStart(2, '0')).join('');
  const short = (sha) => String(sha).slice(0, 7);
  const decisionOf = (data) => (data.verdict ? data.verdict.decision : '');
  const headOf = (data) => (data.review ? data.review.head_sha : '');
  // GitHub's class names without its behaviour hooks (js-*) and without its selected marker
  const classOf = (node) => (node ? Array.from(node.classList).filter((c) => !/^js-/.test(c) && c !== K.SELECTED).join(' ') : '');

  function icon(name) {
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('width', '16');
    svg.setAttribute('height', '16');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(NS, 'path');
    path.setAttribute('d', ICON[name]);
    svg.appendChild(path);
    return svg;
  }
  function addDocStyle() {
    if (document.getElementById('prr-checks-style')) return;
    const style = PRR.el('style', '', DOC_CSS);
    style.id = 'prr-checks-style';
    (document.head || document.documentElement).appendChild(style);
  }

  function context() {
    const m = location.pathname.match(/^\/([^/]+)\/([^/]+)\/pull\/(\d+)\/checks(?:\/|$)/);
    return m ? { owner: m[1], repo: m[2], pr: m[3] } : null;
  }
  const filesUrl = (ctx) => '/' + ctx.owner + '/' + ctx.repo + '/pull/' + ctx.pr + '/files';

  async function load(ctx) {
    try {
      const reply = await chrome.runtime.sendMessage({ v: PRR.contract.version, type: PRR.contract.message.LOAD, owner: ctx.owner, repo: ctx.repo, pr: ctx.pr, head: K.head() });
      return reply || { ok: false, state: 'host-error' };
    } catch (e) { return { ok: false, state: 'host-error' }; }
  }

  const answered = (reply) => (reply ? reply.ok === true : false);
  function addsRows(first, reply) {
    const a = Array.isArray(first.data[reply.rows_key]);
    const b = Array.isArray(reply.data[reply.rows_key]);
    return a ? b : false;
  }

  async function readPart(reviewId, name) {
    let first = null, offset = 0;
    for (let pages = 0; pages < MAX_PAGES; pages++) {
      let reply = null;
      try { reply = await chrome.runtime.sendMessage({ v: PRR.contract.version, type: PART_MESSAGE, review_id: reviewId, part: name, offset }); } catch (e) { return null; }
      if (!answered(reply)) return null;
      if (!first) first = reply;
      else if (reply.rows_key) { if (addsRows(first, reply)) first.data[reply.rows_key].push(...reply.data[reply.rows_key]); }
      if (reply.next == null) break;
      offset = reply.next;
    }
    return first ? first.data : null;
  }
  function partsOf(reviewId) {
    if (partsFor !== reviewId) { parts = new Map(); partsFor = reviewId; }
    PARTS.forEach((name) => { if (!parts.has(name)) parts.set(name, readPart(reviewId, name)); });
    return parts;
  }

  // an empty copy of each of GitHub's wrappers in turn, nested as GitHub nests them; returns the outermost and the innermost
  function nest(chain) {
    const nodes = chain.map((n) => PRR.el(n.localName === 'a' ? 'span' : n.localName, classOf(n)));
    nodes.forEach((n, i) => { if (i) nodes[i - 1].appendChild(n); });
    return { top: nodes[0] || null, leaf: nodes[nodes.length - 1] || null };
  }

  // GitHub's two chevrons, copied as they are: icons only, no text of the page
  function chevrons(tpl) {
    const copy = tpl.chevrons.cloneNode(true);
    [copy, ...Array.from(copy.querySelectorAll('*'))].forEach((n) => {
      n.removeAttribute('id');
      Array.from(n.attributes).filter((a) => /^data-/.test(a.name)).forEach((a) => n.removeAttribute(a.name));
      if (n.classList) Array.from(n.classList).filter((c) => /^js-/.test(c)).forEach((c) => n.classList.remove(c));
    });
    return copy;
  }

  function buildGroup(tpl, data) {
    const decision = decisionOf(data);
    const tone = decision === 'Approve' ? 'success' : 'neutral';
    const phrase = PHRASE[decision] || 'Reviewed';
    const wrap = PRR.el('div', '');
    wrap.setAttribute(OURS, 'group');
    const suite = PRR.el('details', classOf(tpl.suite));
    suite.open = true;
    const summary = PRR.el('summary', classOf(tpl.summary));
    const head = PRR.el('div', classOf(tpl.head));
    const title = PRR.el('span', classOf(tpl.title));
    // GitHub's name is a span, or a link to the workflow run: ours is never a link, so the link's colour class is left out
    const name = PRR.el('span', classOf(tpl.name).split(' ').filter((c) => c !== K.NAME_LINK).join(' '), 'AI review');
    name.setAttribute(OURS, 'title');
    title.appendChild(name);
    head.append(chevrons(tpl), title);
    summary.appendChild(head);
    const body = PRR.el('div', classOf(tpl.body));
    const row = PRR.el('div', classOf(tpl.row));
    row.setAttribute(OURS, 'item');
    const mark = icon(tone);
    mark.setAttribute('class', K.ICON.base.concat('prr-checks-icon', K.ICON[tone]).join(' '));
    mark.removeAttribute('aria-hidden');
    mark.setAttribute('role', 'img');
    mark.setAttribute('aria-label', 'AI review: ' + phrase);
    const link = PRR.el('a', classOf(tpl.link));
    link.setAttribute('href', HASH);
    link.setAttribute(OURS, 'row');
    link.appendChild(PRR.el('span', '', 'AI review'));
    // the icon and the link each sit at the end of their own run of wrappers; the wrappers the two share are built once
    const shared = tpl.toIcon.filter((n) => tpl.toLink.includes(n));
    const base = nest(shared);
    const iconPath = nest(tpl.toIcon.filter((n) => !shared.includes(n)));
    const linkPath = nest(tpl.toLink.filter((n) => !shared.includes(n)));
    const into = base.leaf || row;
    if (iconPath.top) { iconPath.leaf.appendChild(mark); into.appendChild(iconPath.top); } else into.appendChild(mark);
    if (linkPath.top) { linkPath.leaf.appendChild(link); into.appendChild(linkPath.top); } else into.appendChild(link);
    if (base.top) row.appendChild(base.top);
    body.appendChild(row);
    suite.append(summary, body);
    wrap.appendChild(suite);
    return wrap;
  }

  // The entry is the last thing in GitHub's list. GitHub redraws each of its suites inside that suite's own box, so an
  // addition after them stays.
  const placed = () => (group ? group.isConnected : false);
  function placeGroup(tpl, data) {
    if (placed()) { if (group.parentElement === tpl.list && !group.nextElementSibling) return; }
    if (group) group.remove();
    group = buildGroup(tpl, data);
    tpl.list.appendChild(group);
  }

  function stopKeys(node) { ['keydown', 'keyup', 'keypress'].forEach((type) => node.addEventListener(type, (e) => e.stopPropagation())); }

  function buildPane(ctx, data) {
    const node = PRR.el('div', '');
    node.setAttribute(OURS, 'pane');
    node.id = 'prr-checks-pane';
    stopKeys(node);
    // closed: the pane holds review text that is not posted yet, and a script of the page must not read it
    const root = node.attachShadow({ mode: PRR.config.shadowMode });
    root.appendChild(PRR.el('style', '', PANE_CSS));
    const wrap = PRR.el('div', 'wrap');
    const title = PRR.el('h1', '', 'AI review');
    title.tabIndex = -1;
    wrap.appendChild(title);
    const status = PRR.el('p', 'status');
    const head = headOf(data);
    status.appendChild(document.createTextNode('Reviewed at '));
    status.appendChild(PRR.el('code', '', short(head)));
    wrap.appendChild(status);
    if (data.stale) wrap.appendChild(warning(head));
    const slots = {};
    PARTS.forEach((name) => {
      const box = PRR.el('div', 'box ' + name);
      box.dataset.part = name;
      slots[name] = box;
      wrap.appendChild(box);
    });
    const finds = PRR.el('div', 'box findings');
    finds.dataset.part = 'findings';
    wrap.appendChild(finds);
    const more = PRR.el('p', 'more');
    const go = PRR.el('a', '', 'View the findings on Files changed');
    go.setAttribute('href', filesUrl(ctx));
    more.appendChild(go);
    wrap.appendChild(more);
    root.appendChild(wrap);
    return { node, slots, finds };
  }

  function warning(head) {
    const now = K.head();
    const strip = PRR.el('div', 'warn');
    strip.setAttribute('role', 'status');
    strip.dataset.prrChecks = 'stale';
    strip.appendChild(icon('alert'));
    const text = PRR.el('span');
    text.appendChild(document.createTextNode('Reviewed at '));
    text.appendChild(PRR.el('code', '', short(head)));
    text.appendChild(document.createTextNode('. The pull request has moved on' + (now ? ' to ' : '.')));
    if (now) { text.appendChild(PRR.el('code', '', short(now))); text.appendChild(document.createTextNode('.')); }
    text.appendChild(document.createTextNode(' The findings may no longer match the code.'));
    strip.appendChild(text);
    return strip;
  }

  const TIER = { blocks: 'Blocking', fix: 'Should address', nitpick: 'Nitpick', question: 'Question' };
  async function hrefOf(ctx, f) {
    if (f.comment_id) return filesUrl(ctx) + '#r' + encodeURIComponent(String(f.comment_id));
    if (f.path) return filesUrl(ctx) + '#diff-' + await sha256(f.path);
    return '';
  }
  async function fillFindings(ctx, box, findings) {
    box.appendChild(PRR.el('h3', '', 'Findings'));
    if (!findings.length) { box.appendChild(PRR.el('p', 'muted', 'This review has no findings.')); return; }
    const list = PRR.el('ul');
    for (const f of findings) {
      const li = PRR.el('li');
      li.appendChild(PRR.el('span', 'tier', TIER[f.tier] || 'Finding'));
      const line = f.line ? ':' + f.line : '';
      const place = f.path ? f.path + line : '';
      const href = await hrefOf(ctx, f);
      const label = [PRR.clean(f.headline, 200), place, 'Finding'].find(Boolean);
      const link = PRR.el(href ? 'a' : 'span', '', label);
      if (href) link.setAttribute('href', href);
      li.appendChild(link);
      if (place) li.appendChild(PRR.el('span', 'where muted', place));
      list.appendChild(li);
    }
    box.appendChild(list);
  }

  async function fillPart(name, box, promise) {
    const mod = self.PRR_UI ? self.PRR_UI[name] : null;
    const data = await promise;
    const failed = () => box.appendChild(PRR.el('p', 'muted', 'This part could not be shown.'));
    const ready = mod ? !!data : false;
    if (!ready) { failed(); return; }
    try { mod.mount(box, data, name === 'summary' ? { heading: false } : {}); } catch (e) { failed(); }
  }

  function render(ctx, data) {
    const built = buildPane(ctx, data);
    host = built.node;
    shown = data.review.id;
    const got = partsOf(data.review.id);
    PARTS.forEach((name) => fillPart(name, built.slots[name], got.get(name)));
    fillFindings(ctx, built.finds, data.findings || []);
  }

  function reveal(pane, ctx, data) {
    if (pane.hidden !== true) { pane.hidden = true; pane.dataset.prrHid = '1'; }
    const outdated = host ? shown !== data.review.id : true;
    if (outdated) { if (host) host.remove(); render(ctx, data); }
    if (host.previousElementSibling !== pane) pane.after(host);
  }
  // GitHub's own row keeps its selected marker while ours is picked, so two rows look selected: take the marker off, remember it, put it back.
  const MARKS = [K.SELECTED];
  function unmark(list) {
    K.rows(list).filter((row) => !(group && group.contains(row))).forEach((row) => {
      [row, ...Array.from(row.querySelectorAll('*'))].forEach((n) => {
        if (group && group.contains(n)) return;
        const cur = n.getAttribute('aria-current');
        if (cur && cur !== 'false') { taken.push({ n, attr: 'aria-current', value: cur }); n.removeAttribute('aria-current'); }
        if (n.getAttribute('aria-selected') === 'true') { taken.push({ n, attr: 'aria-selected', value: 'true' }); n.removeAttribute('aria-selected'); }
        MARKS.filter((c) => n.classList.contains(c)).forEach((c) => { taken.push({ n, cls: c }); n.classList.remove(c); });
      });
    });
  }
  function remark() {
    taken.splice(0).forEach((t) => { if (t.cls) t.n.classList.add(t.cls); else t.n.setAttribute(t.attr, t.value); });
  }
  function conceal() {
    remark();
    if (host) { host.remove(); host = null; shown = ''; }
    document.querySelectorAll('[data-prr-hid]').forEach((p) => { p.hidden = false; delete p.dataset.prrHid; });
  }
  function cleanup() {
    conceal();
    if (group) { group.remove(); group = null; }
  }

  async function apply() {
    if (running) { again = true; return; }
    running = true;
    try {
      const ctx = PRR.isOff() ? null : context();
      if (!ctx) { if (key) { key = ''; review = null; loading = null; cleanup(); } stamp('idle'); return; }
      const now = ctx.owner + '/' + ctx.repo + '#' + ctx.pr;
      if (now !== key) { key = now; review = null; loading = null; failedAt = 0; cleanup(); }
      const tpl = K.rowTemplate(K.find().elements[0]);
      if (!tpl.list) { cleanup(); stamp('no-anchor', 'list'); return; }
      const pane = K.pane().elements[0];
      if (!pane) { cleanup(); stamp('no-anchor', 'pane'); return; }
      if (!review) {
        const since = Date.now() - failedAt;
        const waiting = failedAt > 0 ? since < PRR.config.graceMs * 2 : false;
        if (waiting) return;
        stamp('loading');
        loading = loading || load(ctx);
        const reply = await loading;
        loading = null;
        if (key !== now) return;
        if (!reply.ok) { failedAt = Date.now(); cleanup(); stamp(reply.state === 'no-review' ? 'no-review' : 'message', reply.state); return; }
        review = reply;
      }
      addDocStyle();
      placeGroup(tpl, review);
      const link = group.querySelector('[' + OURS + '="row"]');
      const item = group.querySelector('[' + OURS + '="item"]');
      if (location.hash === HASH) {
        link.setAttribute('aria-current', 'true');
        item.classList.add(K.SELECTED);
        unmark(tpl.list);
        reveal(pane, ctx, review);
        stamp('selected');
      } else {
        link.removeAttribute('aria-current');
        item.classList.remove(K.SELECTED);
        conceal();
        stamp('ready');
      }
    } catch (e) {
      stamp('message', String(e));
    } finally {
      running = false;
      if (again) { again = false; schedule(); }
    }
  }

  const schedule = () => PRR.loop.schedule();

  function githubRowClicked(target) {
    if (!group) return false;
    if (!(target instanceof Element)) return false;
    const list = K.find().elements[0];
    if (!list) return false;
    // one of GitHub's row links, not a suite's summary: opening or closing a suite picks nothing
    const picks = [list.contains(target), !group.contains(target), !!target.closest('a[href]')];
    return picks.every(Boolean);
  }
  document.addEventListener('click', (e) => {
    if (location.hash !== HASH) return;
    if (!githubRowClicked(e.target)) return;
    history.replaceState(history.state, '', location.pathname + location.search);
    conceal();
    schedule();
  }, true);

  PRR.loop.register('checks', apply, { surfaces: ['checks tab'], stamp: 'prrChecks' });
})(self.PRR);
